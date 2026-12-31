import type { INodeProperties } from 'n8n-workflow';

import {
	attributesMapper,
	listOptions,
	locator,
	show,
	simplifyOption,
	updatedSince,
} from './common';

const RESOURCE = 'contact';

const source: INodeProperties = {
	displayName: 'Source',
	name: 'source',
	type: 'options',
	default: 'otro',
	description: 'Where the contact came from',
	options: [
		{ name: 'Form', value: 'formulario' },
		{ name: 'Google', value: 'google' },
		{ name: 'Instagram', value: 'instagram' },
		{ name: 'Other', value: 'otro' },
		{ name: 'Outreach', value: 'prospeccion' },
		{ name: 'Referral', value: 'referido' },
		{ name: 'WhatsApp', value: 'whatsapp' },
	],
};

const email: INodeProperties = {
	displayName: 'Email',
	name: 'email',
	type: 'string',
	default: '',
	placeholder: 'e.g. nathan@example.com',
};

const optionalFields: INodeProperties[] = [
	{
		displayName: 'Google Click ID (Gclid)',
		name: 'gclid',
		type: 'string',
		default: '',
		description: 'The gclid of the ad click, so Loona can attribute the contact to its campaign',
	},
	{
		displayName: 'Job Title',
		name: 'roleTitle',
		type: 'string',
		default: '',
		placeholder: 'e.g. Marketing Manager',
	},
	{
		displayName: 'Meta Click ID (Fbclid)',
		name: 'fbclid',
		type: 'string',
		default: '',
		description: 'The fbclid of the ad click, so Loona can attribute the contact to its campaign',
	},
	{
		displayName: 'Notes',
		name: 'notes',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
	},
	{
		displayName: 'Phone',
		name: 'phone',
		type: 'string',
		default: '',
		placeholder: 'e.g. +1 555 010 0100',
		description: 'Include the country code',
	},
	source,
];

export const contactDescription: INodeProperties[] = [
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
				description: 'Create a new contact',
				action: 'Create a contact',
			},
			{
				name: 'Create or Update',
				value: 'upsert',
				description:
					'Create a new contact, or update the current one if it already exists (upsert)',
				action: 'Create or update a contact',
			},
			{ name: 'Get', value: 'get', description: 'Retrieve a contact', action: 'Get a contact' },
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Retrieve a list of contacts',
				action: 'Get many contacts',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a contact',
				action: 'Update a contact',
			},
		],
		default: 'create',
	},
	locator({
		displayName: 'Contact',
		name: 'contactId',
		searchListMethod: 'searchContacts',
		required: true,
		displayOptions: show(RESOURCE, ['get', 'update']),
	}),
	{
		...email,
		required: true,
		displayOptions: show(RESOURCE, ['upsert']),
		description:
			'If a contact already has this email, Loona updates it. Otherwise, it creates one.',
	},
	{
		displayName: 'Full Name',
		name: 'fullName',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Nathan Smith',
		displayOptions: show(RESOURCE, ['create', 'upsert']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(RESOURCE, ['create']),
		options: [email, ...optionalFields],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(RESOURCE, ['upsert']),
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
			email,
			{ displayName: 'Full Name', name: 'fullName', type: 'string', default: '' },
			...optionalFields,
		],
	},
	attributesMapper(RESOURCE, ['create', 'upsert', 'update'], {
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
			locator({
				displayName: 'Client',
				name: 'clientId',
				searchListMethod: 'searchClients',
				description: 'Only contacts linked to this client',
			}),
			{
				displayName: 'Search',
				name: 'search',
				type: 'string',
				default: '',
				description: 'Text to look for in the name, email or phone',
			},
			source,
			updatedSince,
		],
	},
	simplifyOption(RESOURCE),
];
