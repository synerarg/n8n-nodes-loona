import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
	ResourceMapperValue,
} from 'n8n-workflow';
import { jsonParse, NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { clientDescription } from './descriptions/client';
import { contactDescription } from './descriptions/contact';
import { customObjectDescription } from './descriptions/customObject';
import { dealDescription } from './descriptions/deal';
import { eventDescription } from './descriptions/event';
import { taskDescription } from './descriptions/task';
import {
	attributeValues,
	getCustomFields,
	getEventFields,
	getObjectAttributes,
} from './shared/attributes';
import { idempotencyKey } from './shared/idempotency';
import {
	getMembers,
	searchClients,
	searchContacts,
	searchCustomObjects,
	searchDeals,
	searchEvents,
	searchMembers,
	searchObjectRecords,
	searchObjectStages,
	searchStages,
	searchTasks,
} from './shared/search';
import { simplify } from './shared/simplify';
import { loonaRequest, loonaRequestAll, pathSegment } from './shared/transport';
import { toApiFields, toList } from './shared/values';

/** Where each resource lives in the API, the parameter with its ID and the one with its name. */
const RESOURCES: Record<string, { path: string; id: string; name: string; apiName: string }> = {
	contact: { path: '/contacts', id: 'contactId', name: 'fullName', apiName: 'full_name' },
	client: { path: '/clients', id: 'clientId', name: 'name', apiName: 'name' },
	deal: { path: '/pipeline', id: 'dealId', name: 'title', apiName: 'title' },
	task: { path: '/tasks', id: 'taskId', name: 'title', apiName: 'title' },
	customObject: { path: '/modules', id: 'recordId', name: 'title', apiName: 'title' },
};

function textParameter(context: IExecuteFunctions, name: string, itemIndex: number): string {
	const value = context.getNodeParameter(name, itemIndex, '', { extractValue: true });
	return String(value ?? '').trim();
}

function recordsPath(context: IExecuteFunctions, resource: string, itemIndex: number): string {
	const { path } = RESOURCES[resource];
	if (resource !== 'customObject') return path;
	const slug = textParameter(context, 'customObject', itemIndex);
	if (!slug) {
		throw new NodeOperationError(context.getNode(), 'Pick a custom object', { itemIndex });
	}
	return `${path}/${pathSegment(slug)}/records`;
}

/** The body of a create or an update. */
function recordBody(
	context: IExecuteFunctions,
	resource: string,
	operation: string,
	itemIndex: number,
): IDataObject {
	const clearEmpty = operation === 'update';
	const options = { timeZone: context.getTimezone(), clearEmpty };
	const collection = clearEmpty ? 'updateFields' : 'additionalFields';
	const { links, services, ...fields } = context.getNodeParameter(
		collection,
		itemIndex,
		{},
	) as IDataObject;
	const body = toApiFields(fields, options);

	if (!clearEmpty) {
		const { name, apiName } = RESOURCES[resource];
		body[apiName] = context.getNodeParameter(name, itemIndex) as string;
	}
	if (operation === 'upsert') body.email = context.getNodeParameter('email', itemIndex) as string;
	if (services !== undefined) body.services = toList(services);
	if (body.assignee_member_ids !== undefined) {
		body.assignee_member_ids = toList(body.assignee_member_ids);
	}
	if (links !== undefined) {
		const records = ((links as IDataObject).records ?? []) as IDataObject[];
		body.links = records.map(({ entity, recordId }) => ({ entity, record_id: recordId }));
	}

	if (resource !== 'task') {
		const mapped = context.getNodeParameter('customAttributes', itemIndex, undefined) as
			| ResourceMapperValue
			| undefined;
		const values = attributeValues(mapped, options);
		if (Object.keys(values).length > 0) {
			body[resource === 'customObject' ? 'values' : 'custom_fields'] = values;
		}
	}
	return body;
}

function parseEventData(context: IExecuteFunctions, text: string, itemIndex: number): IDataObject {
	const data = jsonParse<unknown>(text.trim() || '{}', { fallbackValue: null });
	if (data && typeof data === 'object' && !Array.isArray(data)) return data as IDataObject;
	throw new NodeOperationError(context.getNode(), 'Event Data must be a JSON object', {
		itemIndex,
	});
}

async function sendEvent(context: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const options = { timeZone: context.getTimezone(), clearEmpty: false };
	let payload: IDataObject;
	if (context.getNodeParameter('dataMode', itemIndex) === 'json') {
		const raw = context.getNodeParameter('eventJson', itemIndex) as string | IDataObject;
		payload = typeof raw === 'string' ? parseEventData(context, raw, itemIndex) : raw;
	} else {
		const mapped = context.getNodeParameter('eventFields', itemIndex, undefined) as
			| ResourceMapperValue
			| undefined;
		payload = attributeValues(mapped, options);
	}
	const response = await loonaRequest(context, {
		method: 'POST',
		path: '/events',
		body: {
			...toApiFields(
				context.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject,
				options,
			),
			event: textParameter(context, 'event', itemIndex),
			payload,
		},
		itemIndex,
	});
	const { accepted, event, run_ids } = response as unknown as IDataObject;
	return { accepted, event, run_ids };
}

async function runOperation(
	context: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject | IDataObject[]> {
	const resource = context.getNodeParameter('resource', itemIndex) as string;
	const operation = context.getNodeParameter('operation', itemIndex) as string;
	if (resource === 'event') return await sendEvent(context, itemIndex);
	if (!RESOURCES[resource]) {
		throw new NodeOperationError(context.getNode(), `The resource "${resource}" is not supported`, {
			itemIndex,
		});
	}
	const path = recordsPath(context, resource, itemIndex);

	if (operation === 'create' || operation === 'upsert') {
		const body = recordBody(context, resource, operation, itemIndex);
		const { data } = await loonaRequest(context, {
			method: 'POST',
			path,
			qs: operation === 'upsert' ? { on_conflict: 'email' } : undefined,
			body,
			headers: { 'Idempotency-Key': idempotencyKey(context, itemIndex, body) },
			itemIndex,
		});
		return data;
	}

	if (operation === 'getAll') {
		const returnAll = context.getNodeParameter('returnAll', itemIndex) as boolean;
		const filters = toApiFields(context.getNodeParameter('filters', itemIndex, {}) as IDataObject, {
			timeZone: context.getTimezone(),
			clearEmpty: false,
		});
		if (filters.assignee_member_ids !== undefined) {
			const ids = toList(filters.assignee_member_ids);
			if (ids.length > 0) filters.assignee_member_ids = ids.join(',');
			else delete filters.assignee_member_ids;
		}
		const rows = await loonaRequestAll(
			context,
			{ path, qs: filters, itemIndex },
			{
				max: returnAll ? undefined : (context.getNodeParameter('limit', itemIndex) as number),
				paging: resource === 'customObject' ? 'cursor' : 'offset',
			},
		);
		const isSimple = context.getNodeParameter('simplify', itemIndex) as boolean;
		return isSimple ? rows.map((row) => simplify(resource, row)) : rows;
	}

	const id = textParameter(context, RESOURCES[resource].id, itemIndex);
	if (!id) {
		throw new NodeOperationError(context.getNode(), 'Pick a record or paste its ID', { itemIndex });
	}
	const recordPath = `${path}/${pathSegment(id)}`;

	if (operation === 'get') {
		const { data } = await loonaRequest(context, { path: recordPath, itemIndex });
		return context.getNodeParameter('simplify', itemIndex) ? simplify(resource, data) : data;
	}
	if (operation === 'update') {
		const body = recordBody(context, resource, operation, itemIndex);
		if (Object.keys(body).length === 0) {
			throw new NodeOperationError(context.getNode(), 'Add at least one field to update', {
				itemIndex,
			});
		}
		const { data } = await loonaRequest(context, {
			method: 'PATCH',
			path: recordPath,
			body,
			itemIndex,
		});
		return data;
	}
	throw new NodeOperationError(context.getNode(), `The operation "${operation}" is not supported`, {
		itemIndex,
	});
}

/**
 * Programmatic rather than declarative: API errors are translated by code, lists page in two ways (offset and cursor),
 * creations carry an idempotency key built from the execution, and the custom attributes are only known at runtime.
 */
export class Loona implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Loona',
		name: 'loona',
		icon: { light: 'file:../../icons/loona.svg', dark: 'file:../../icons/loona.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Create, update and find contacts, clients, deals, tasks and custom objects in Loona',
		defaults: { name: 'Loona' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'loonaApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Client', value: 'client' },
					{ name: 'Contact', value: 'contact' },
					{ name: 'Custom Object', value: 'customObject' },
					{ name: 'Deal', value: 'deal' },
					{ name: 'Event', value: 'event' },
					{ name: 'Task', value: 'task' },
				],
				default: 'contact',
			},
			...contactDescription,
			...clientDescription,
			...dealDescription,
			...taskDescription,
			...customObjectDescription,
			...eventDescription,
		],
	};

	methods = {
		loadOptions: { getMembers },
		listSearch: {
			searchClients,
			searchContacts,
			searchCustomObjects,
			searchDeals,
			searchEvents,
			searchMembers,
			searchObjectRecords,
			searchObjectStages,
			searchStages,
			searchTasks,
		},
		resourceMapping: { getCustomFields, getEventFields, getObjectAttributes },
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const result = await runOperation(this, itemIndex);
				for (const json of Array.isArray(result) ? result : [result]) {
					returnData.push({ json, pairedItem: { item: itemIndex } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: itemIndex },
					});
					continue;
				}
				// An error that n8n already wrapped comes back unchanged.
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error, { itemIndex });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex });
			}
		}
		return [returnData];
	}
}
