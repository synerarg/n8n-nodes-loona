import type {
	IDataObject,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes } from 'n8n-workflow';

import { simplify } from '../Loona/shared/simplify';
import { loonaRequest } from '../Loona/shared/transport';
import { readCreated, readUpdated, startMark, type Mark } from './polling';

const PATHS: Record<string, string> = {
	contact: '/contacts',
	client: '/clients',
	deal: '/pipeline',
	task: '/tasks',
};

/**
 * Where each trigger started, by workflow and node. n8n polls once while activating a workflow and drops the static data
 * of that poll when it returns nothing, so without this the records saved until the first scheduled poll would be lost.
 */
const startedMarks = new Map<string, Mark>();

export class LoonaTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Loona Trigger',
		name: 'loonaTrigger',
		icon: { light: 'file:../../icons/loona.svg', dark: 'file:../../icons/loona.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when a contact, client, deal or task changes in Loona',
		defaults: { name: 'Loona Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'loonaApi', required: true }],
		properties: [
			{
				displayName: 'Trigger On',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Client Created', value: 'client.created' },
					{ name: 'Client Created or Updated', value: 'client.updated' },
					{ name: 'Contact Created', value: 'contact.created' },
					{ name: 'Contact Created or Updated', value: 'contact.updated' },
					{ name: 'Deal Created', value: 'deal.created' },
					{ name: 'Deal Created or Updated', value: 'deal.updated' },
					{ name: 'Task Created', value: 'task.created' },
					{ name: 'Task Created or Updated', value: 'task.updated' },
				],
				default: 'contact.created',
			},
			{
				displayName:
					'Changing only a custom attribute or a relation in Loona does not start the workflow',
				name: 'updatedNotice',
				type: 'notice',
				default: '',
				displayOptions: {
					show: {
						event: ['client.updated', 'contact.updated', 'deal.updated', 'task.updated'],
					},
				},
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description:
					'Whether to return a simplified version of the response instead of the raw data',
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const event = this.getNodeParameter('event') as string;
		const [resource, change] = event.split('.');
		const path = PATHS[resource];
		const isSimple = this.getNodeParameter('simplify') as boolean;
		const toItems = (rows: IDataObject[]) =>
			rows.map((row) => ({ json: isSimple ? simplify(resource, row) : row }));

		try {
			if (this.getMode() === 'manual') {
				const { data } = await loonaRequest<IDataObject[]>(this, { path, qs: { limit: 1 } });
				return data.length > 0 ? [toItems(data)] : null;
			}

			const state = this.getWorkflowStaticData('node') as { mark?: Mark };
			let current = state.mark;
			if (current?.source !== event) {
				const key = `${this.getWorkflow().id}:${this.getNode().id}`;
				current = startedMarks.get(key);
				if (current?.source !== event) {
					current = await startMark(this, path, event);
					startedMarks.set(key, current);
					state.mark = current;
					return null;
				}
			}
			const read = change === 'created' ? readCreated : readUpdated;
			const { rows, mark } = await read(this, path, current);
			// Only now, with the whole reading done: if a request fails, the next poll starts again from the same mark.
			state.mark = mark;
			return rows.length > 0 ? [toItems(rows)] : null;
		} catch (error) {
			// An error that is already a NodeApiError comes back unchanged.
			throw new NodeApiError(this.getNode(), error as JsonObject);
		}
	}
}
