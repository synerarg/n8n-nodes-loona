import type { INodeProperties } from 'n8n-workflow';

import { locator, show } from './common';

const RESOURCE = 'event';

export const eventDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [RESOURCE] } },
		options: [
			{
				name: 'Send',
				value: 'send',
				description: 'Start the Loona workflows that listen to a custom event',
				action: 'Send an event',
			},
		],
		default: 'send',
	},
	locator({
		displayName: 'Event',
		name: 'event',
		searchListMethod: 'searchEvents',
		manual: { displayName: 'By Key', name: 'key', placeholder: 'e.g. demo.booked' },
		required: true,
		displayOptions: show(RESOURCE, ['send']),
		description:
			'A custom event created in Loona under Workflows. The list needs the events:read scope.',
	}),
	{
		displayName: 'Specify Data',
		name: 'dataMode',
		type: 'options',
		noDataExpression: true,
		displayOptions: show(RESOURCE, ['send']),
		options: [
			{ name: 'Using Fields Below', value: 'fields' },
			{ name: 'Using JSON', value: 'json' },
		],
		default: 'fields',
	},
	{
		displayName: 'Event Data',
		name: 'eventFields',
		type: 'resourceMapper',
		noDataExpression: true,
		default: { mappingMode: 'defineBelow', value: null },
		displayOptions: show(RESOURCE, ['send'], { dataMode: ['fields'] }),
		typeOptions: {
			loadOptionsDependsOn: ['event.value'],
			resourceMapper: {
				resourceMapperMethod: 'getEventFields',
				mode: 'add',
				addAllFields: true,
				supportAutoMap: false,
				hideNoDataError: true,
				fieldWords: { singular: 'field', plural: 'fields' },
			},
		},
	},
	{
		displayName: 'Event Data (JSON)',
		name: 'eventJson',
		type: 'json',
		default: '{}',
		displayOptions: show(RESOURCE, ['send'], { dataMode: ['json'] }),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(RESOURCE, ['send']),
		description: 'The records the event is about, so the workflow can use them',
		options: [
			locator({ displayName: 'Client', name: 'clientId', searchListMethod: 'searchClients' }),
			locator({ displayName: 'Contact', name: 'contactId', searchListMethod: 'searchContacts' }),
			locator({ displayName: 'Deal', name: 'dealId', searchListMethod: 'searchDeals' }),
		],
	},
];
