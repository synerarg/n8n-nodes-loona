import type { INodeProperties } from 'n8n-workflow';

import {
	attributesMapper,
	BY_KEY,
	listOptions,
	locator,
	show,
	simplifyOption,
	updatedSince,
} from './common';

const RESOURCE = 'deal';

const stage = (description: string) =>
	locator({
		displayName: 'Stage',
		name: 'stage',
		searchListMethod: 'searchStages',
		manual: BY_KEY,
		description,
	});

const optionalFields: INodeProperties[] = [
	{
		displayName: 'Amount',
		name: 'amount',
		type: 'number',
		typeOptions: { minValue: 0, numberPrecision: 2 },
		default: 0,
	},
	locator({ displayName: 'Client', name: 'clientId', searchListMethod: 'searchClients' }),
	locator({ displayName: 'Contact', name: 'contactId', searchListMethod: 'searchContacts' }),
	{
		displayName: 'Expected Close Date',
		name: 'expectedCloseDate',
		type: 'dateTime',
		default: '',
		description: 'Loona keeps the day and ignores the time',
	},
	{
		displayName: 'Notes',
		name: 'notes',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
	},
	locator({
		displayName: 'Owner',
		name: 'ownerMemberId',
		searchListMethod: 'searchMembers',
		description: 'The list needs the tasks:read scope. Without it, use the ID.',
	}),
	stage('If you leave it out, a new deal starts in the first stage'),
];

export const dealDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [RESOURCE] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Create a new deal',
				action: 'Create a deal',
			},
			{ name: 'Get', value: 'get', description: 'Retrieve a deal', action: 'Get a deal' },
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Retrieve a list of deals',
				action: 'Get many deals',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a deal or move it to another stage',
				action: 'Update a deal',
			},
		],
		default: 'create',
	},
	locator({
		displayName: 'Deal',
		name: 'dealId',
		searchListMethod: 'searchDeals',
		required: true,
		displayOptions: show(RESOURCE, ['get', 'update']),
	}),
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Website redesign',
		displayOptions: show(RESOURCE, ['create']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(RESOURCE, ['create']),
		options: optionalFields,
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(RESOURCE, ['update']),
		description: 'Only the fields you add change. One left empty is cleared in Loona.',
		options: [
			...optionalFields,
			{ displayName: 'Title', name: 'title', type: 'string', default: '' },
		],
	},
	attributesMapper(RESOURCE, ['create', 'update'], {
		method: 'getCustomFields',
		dependsOn: ['resource'],
	}),
	...listOptions(RESOURCE),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show(RESOURCE, ['getAll']),
		options: [
			{
				displayName: 'Search',
				name: 'search',
				type: 'string',
				default: '',
				description: 'Text to look for in the title or notes',
			},
			stage('Only deals in this stage'),
			updatedSince,
		],
	},
	simplifyOption(RESOURCE),
];
