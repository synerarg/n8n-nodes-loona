import type { INodeProperties } from 'n8n-workflow';

import {
	attributesMapper,
	listOptions,
	locator,
	show,
	simplifyOption,
	updatedSince,
} from './common';

const RESOURCE = 'client';

const status: INodeProperties = {
	displayName: 'Status',
	name: 'status',
	type: 'options',
	default: 'activo',
	options: [
		{ name: 'Active', value: 'activo' },
		{ name: 'Inactive', value: 'inactivo' },
		{ name: 'Lost', value: 'perdido' },
	],
};

const email: INodeProperties = {
	displayName: 'Email',
	name: 'email',
	type: 'string',
	default: '',
	placeholder: 'e.g. hello@example.com',
};
const monthlyValue: INodeProperties = {
	displayName: 'Monthly Value',
	name: 'monthlyValue',
	type: 'number',
	typeOptions: { minValue: 0, numberPrecision: 2 },
	default: 0,
};
const notes: INodeProperties = {
	displayName: 'Notes',
	name: 'notes',
	type: 'string',
	typeOptions: { rows: 4 },
	default: '',
};
const phone: INodeProperties = {
	displayName: 'Phone',
	name: 'phone',
	type: 'string',
	default: '',
	placeholder: 'e.g. +1 555 010 0100',
};
const website: INodeProperties = {
	displayName: 'Website',
	name: 'website',
	type: 'string',
	default: '',
	placeholder: 'e.g. https://example.com',
	description: 'Must start with http:// or https://',
};

export const clientDescription: INodeProperties[] = [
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
				description: 'Create a new client',
				action: 'Create a client',
			},
			{ name: 'Get', value: 'get', description: 'Retrieve a client', action: 'Get a client' },
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Retrieve a list of clients',
				action: 'Get many clients',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a client',
				action: 'Update a client',
			},
		],
		default: 'create',
	},
	locator({
		displayName: 'Client',
		name: 'clientId',
		searchListMethod: 'searchClients',
		required: true,
		displayOptions: show(RESOURCE, ['get', 'update']),
	}),
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Acme Inc.',
		displayOptions: show(RESOURCE, ['create']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(RESOURCE, ['create']),
		options: [email, monthlyValue, notes, phone, status, website],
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
			{ displayName: 'Contact Name', name: 'contactName', type: 'string', default: '' },
			email,
			monthlyValue,
			{ displayName: 'Name', name: 'name', type: 'string', default: '' },
			{ displayName: 'Next Action Date', name: 'nextActionAt', type: 'dateTime', default: '' },
			{ displayName: 'Next Action Note', name: 'nextActionNote', type: 'string', default: '' },
			notes,
			locator({
				displayName: 'Owner',
				name: 'ownerMemberId',
				searchListMethod: 'searchMembers',
				description: 'The list needs the tasks:read scope. Without it, use the ID.',
			}),
			phone,
			{
				displayName: 'Services',
				name: 'services',
				type: 'string',
				default: '',
				placeholder: 'e.g. SEO, Ads',
				description: 'Comma-separated list. It replaces the current one.',
			},
			status,
			website,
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
				description: 'Text to look for in the name or email',
			},
			status,
			updatedSince,
		],
	},
	simplifyOption(RESOURCE),
];
