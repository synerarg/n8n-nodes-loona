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

const RESOURCE = 'customObject';

const stage = (description: string) =>
	locator({
		displayName: 'Stage',
		name: 'stage',
		searchListMethod: 'searchObjectStages',
		manual: BY_KEY,
		description,
	});

export const customObjectDescription: INodeProperties[] = [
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
				description: 'Create a new record',
				action: 'Create a custom object record',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Retrieve a record',
				action: 'Get a custom object record',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Retrieve a list of records',
				action: 'Get many custom object records',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a record',
				action: 'Update a custom object record',
			},
		],
		default: 'create',
	},
	locator({
		displayName: 'Custom Object',
		name: 'customObject',
		searchListMethod: 'searchCustomObjects',
		manual: { displayName: 'By Slug', name: 'slug', placeholder: 'e.g. properties' },
		required: true,
		displayOptions: { show: { resource: [RESOURCE] } },
		description: 'An object your workspace created, such as Properties or Vehicles',
	}),
	locator({
		displayName: 'Record',
		name: 'recordId',
		searchListMethod: 'searchObjectRecords',
		typeOptions: { loadOptionsDependsOn: ['customObject.value'] },
		required: true,
		displayOptions: show(RESOURCE, ['get', 'update']),
	}),
	{
		displayName: 'Name',
		name: 'title',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show(RESOURCE, ['create']),
		description: 'The name of the record',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(RESOURCE, ['create']),
		options: [stage('The stage where the record starts')],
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
			{ displayName: 'Name', name: 'title', type: 'string', default: '' },
			stage('The stage to move the record to'),
		],
	},
	attributesMapper(RESOURCE, ['create', 'update'], {
		method: 'getObjectAttributes',
		dependsOn: ['customObject.value', 'operation'],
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
				description: 'Text to look for in the name',
			},
			stage('Only records in this stage'),
			updatedSince,
		],
	},
	simplifyOption(RESOURCE),
];
