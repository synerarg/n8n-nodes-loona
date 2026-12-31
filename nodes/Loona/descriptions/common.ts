import type { IDisplayOptions, INodeProperties } from 'n8n-workflow';

export function show(resource: string, operation: string[], extra = {}): IDisplayOptions {
	return { show: { resource: [resource], operation, ...extra } };
}

interface LocatorOptions extends Partial<INodeProperties> {
	displayName: string;
	name: string;
	searchListMethod: string;
	/** What the second mode asks for: an ID by default. */
	manual?: { displayName: string; name: string; placeholder: string };
}

/** A record picked from a searchable list or typed by hand. */
export function locator({
	searchListMethod,
	manual,
	...property
}: LocatorOptions): INodeProperties {
	return {
		...property,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod, searchable: true },
			},
			{
				displayName: manual?.displayName ?? 'By ID',
				name: manual?.name ?? 'id',
				type: 'string',
				placeholder: manual?.placeholder ?? 'e.g. 3f0c2a5e-7d0b-4a67-9a59-0d1f3c1f7a01',
			},
		],
	};
}

export const BY_KEY = { displayName: 'By Key', name: 'key', placeholder: 'e.g. lead' };

/** The mapper with the custom attributes of the workspace. */
export function attributesMapper(
	resource: string,
	operation: string[],
	options: { method: string; dependsOn?: string[] },
): INodeProperties {
	return {
		displayName: 'Custom Attributes',
		name: 'customAttributes',
		type: 'resourceMapper',
		noDataExpression: true,
		default: { mappingMode: 'defineBelow', value: null },
		displayOptions: show(resource, operation),
		description:
			'The attributes your workspace added to this object. An attribute left empty is not sent.',
		typeOptions: {
			...(options.dependsOn ? { loadOptionsDependsOn: options.dependsOn } : {}),
			resourceMapper: {
				resourceMapperMethod: options.method,
				mode: 'add',
				addAllFields: false,
				supportAutoMap: false,
				hideNoDataError: true,
				fieldWords: { singular: 'attribute', plural: 'attributes' },
			},
		},
	};
}

/** Return All, Limit and Simplify, the same in every resource. */
export function listOptions(resource: string): INodeProperties[] {
	return [
		{
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			default: false,
			displayOptions: show(resource, ['getAll']),
			description: 'Whether to return all results or only up to a given limit',
		},
		{
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 50,
			displayOptions: show(resource, ['getAll'], { returnAll: [false] }),
			description: 'Max number of results to return',
		},
	];
}

export function simplifyOption(resource: string): INodeProperties {
	return {
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		default: true,
		displayOptions: show(resource, ['get', 'getAll']),
		description: 'Whether to return a simplified version of the response instead of the raw data',
	};
}

export const updatedSince: INodeProperties = {
	displayName: 'Updated Since',
	name: 'updatedSince',
	type: 'dateTime',
	default: '',
	description:
		'Only records created or updated from this moment on, oldest change first. Changing only a custom attribute does not count as an update.',
};
