import type {
	FieldType,
	IDataObject,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	ResourceMapperField,
	ResourceMapperFields,
	ResourceMapperValue,
} from 'n8n-workflow';
import { jsonParse } from 'n8n-workflow';

import { loadMembers } from './search';
import { loonaRequest, pathSegment } from './transport';
import { locatorValue, toDay, toInstant, toList } from './values';

interface Attribute {
	key: string;
	label: string;
	type: string;
	required: boolean;
	options: INodePropertyOptions[];
	multi: boolean;
}

/** Loona calculates these, or writes them from the other side of the relation. */
const COMPUTED = new Set(['formula', 'rollup', 'reference']);
const NUMBERS = new Set(['number', 'currency', 'percent', 'progress', 'rating', 'duration']);
const PICK_ONE = new Set(['select', 'status', 'urgency']);

const HINTS: Record<string, string> = {
	daterange: '{"start": "2027-01-01", "end": "2027-01-31"}',
	location: '{"line1": "", "city": "", "region": "", "postcode": "", "country": ""}',
	multiselect: '["Option"]',
};

function fieldType(attribute: Attribute): FieldType {
	if (NUMBERS.has(attribute.type)) return 'number';
	if (attribute.type === 'checkbox') return 'boolean';
	if (attribute.type === 'date' || attribute.type === 'timestamp') return 'dateTime';
	if (attribute.type === 'multiselect' || attribute.multi) return 'array';
	if (attribute.type === 'daterange' || attribute.type === 'location') return 'object';
	return attribute.options.length > 0 ? 'options' : 'string';
}

function fieldLabel(attribute: Attribute): string {
	if (attribute.type === 'record') {
		return `${attribute.label} (${attribute.multi ? 'list of record IDs' : 'record ID'})`;
	}
	if (attribute.type === 'user' && attribute.options.length === 0) {
		return `${attribute.label} (member ID)`;
	}
	const hint = HINTS[attribute.type];
	return hint ? `${attribute.label}, as ${hint}` : attribute.label;
}

/** The type travels in the field ID because n8n only keeps the ID and the value when the workflow runs. */
const fieldId = (attribute: Attribute) => `${attribute.key}::${attribute.type}`;

function toMapperField(attribute: Attribute): ResourceMapperField {
	const type = fieldType(attribute);
	return {
		id: fieldId(attribute),
		displayName: fieldLabel(attribute),
		type,
		required: attribute.required,
		display: true,
		defaultMatch: false,
		canBeUsedToMatch: false,
		...(type === 'options' ? { options: attribute.options } : {}),
	};
}

const STRUCTURED = new Set(['multiselect', 'daterange', 'location', 'record', 'user']);

/** The mapper hands lists, objects and booleans over as text when they are typed by hand. */
function fromText(type: string, value: IDataObject[string]): IDataObject[string] {
	if (typeof value !== 'string') return value;
	const text = value.trim();
	if (type === 'checkbox' && /^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
	if (!STRUCTURED.has(type)) return value;
	if (/^[[{]/.test(text)) return jsonParse<IDataObject[string]>(text, { fallbackValue: value });
	return type === 'multiselect' ? toList(text) : text;
}

/** Turns the mapped values into `{ <attribute>: value }`. A field left untouched (`null`) is not sent. */
export function attributeValues(
	mapped: ResourceMapperValue | undefined,
	options: { timeZone: string; clearEmpty: boolean },
): IDataObject {
	const values: IDataObject = {};
	for (const [id, value] of Object.entries((mapped?.value ?? {}) as IDataObject)) {
		if (value === null || value === undefined) continue;
		const at = id.lastIndexOf('::');
		const key = at === -1 ? id : id.slice(0, at);
		const type = at === -1 ? '' : id.slice(at + 2);
		if (value === '') {
			if (options.clearEmpty) values[key] = null;
		} else if (type === 'date') {
			values[key] = toDay(value);
		} else if (type === 'timestamp') {
			values[key] = toInstant(value, options.timeZone);
		} else {
			values[key] = fromText(type, value);
		}
	}
	return values;
}

/** People are shown by name. Without the `tasks:read` scope their ID can still be typed. */
async function withMembers(
	context: ILoadOptionsFunctions,
	attributes: Attribute[],
): Promise<Attribute[]> {
	if (!attributes.some((attribute) => attribute.type === 'user')) return attributes;
	const members = await loadMembers(context).catch(() => []);
	return attributes.map((attribute) =>
		attribute.type === 'user' ? { ...attribute, options: members } : attribute,
	);
}

interface CustomFieldDefinition {
	id: string;
	label: string;
	field_type: string;
	options: string[];
	locked: boolean;
}

/** The custom attributes of clients, contacts or deals. */
export async function getCustomFields(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
	const resource = this.getNodeParameter('resource') as string;
	const { data } = await loonaRequest<CustomFieldDefinition[]>(this, {
		path: '/custom-fields',
		qs: { entity: resource === 'deal' ? 'pipeline' : resource },
	});
	const attributes = data
		.filter(
			(field) => !field.locked && !COMPUTED.has(field.field_type) && field.field_type !== 'record',
		)
		.map<Attribute>((field) => ({
			key: field.id,
			label: field.label,
			type: field.field_type,
			required: false,
			options: PICK_ONE.has(field.field_type)
				? field.options.map((option) => ({ name: option, value: option }))
				: [],
			multi: false,
		}));
	return {
		fields: (await withMembers(this, attributes)).map(toMapperField),
		emptyFieldsNotice: 'This object has no custom attributes in Loona',
	};
}

interface ObjectAttribute {
	key: string;
	id: string | null;
	type: string;
	label: string;
	required: boolean;
	options: Array<{ value: string; label: string }>;
	relation: { multi: boolean; mirror: boolean } | null;
}

/** The attributes of the chosen custom object. */
export async function getObjectAttributes(
	this: ILoadOptionsFunctions,
): Promise<ResourceMapperFields> {
	const slug = String(
		locatorValue(this.getNodeParameter('customObject', undefined, { extractValue: true })) ?? '',
	);
	if (!slug) return { fields: [], emptyFieldsNotice: 'Pick a custom object first' };

	const isCreate = this.getNodeParameter('operation') === 'create';
	const { data } = await loonaRequest<{ attributes: ObjectAttribute[] }>(this, {
		path: `/modules/${pathSegment(slug)}`,
	});
	const attributes = data.attributes
		// Built-in attributes (`id: null`) such as the name and the stage have their own fields.
		.filter(({ id, type, relation }) => id !== null && !COMPUTED.has(type) && !relation?.mirror)
		.map<Attribute>((attribute) => ({
			key: attribute.key,
			label: attribute.label,
			type: attribute.type,
			required: isCreate && attribute.required,
			options: PICK_ONE.has(attribute.type)
				? attribute.options.map(({ value, label }) => ({ name: label, value }))
				: [],
			multi: attribute.relation?.multi ?? false,
		}));
	return {
		fields: (await withMembers(this, attributes)).map(toMapperField),
		emptyFieldsNotice: 'This object has no custom attributes in Loona',
	};
}

interface EventDefinition {
	key: string;
	fields: Array<{ key: string; label: string; type: string; required: boolean }>;
}

/** The data that the chosen custom event expects. */
export async function getEventFields(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
	const key = locatorValue(this.getNodeParameter('event', undefined, { extractValue: true }));
	const { data } = await loonaRequest<EventDefinition[]>(this, { path: '/events' });
	const fields = data.find((event) => event.key === key)?.fields ?? [];
	return {
		fields: fields.map((field) =>
			toMapperField({
				key: field.key,
				label: field.label,
				type: field.type === 'boolean' ? 'checkbox' : field.type,
				required: field.required,
				options: [],
				multi: false,
			}),
		),
		emptyFieldsNotice: 'This event has no data fields in Loona',
	};
}
