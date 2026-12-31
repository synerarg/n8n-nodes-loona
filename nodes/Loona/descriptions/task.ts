import type { INodeProperties } from 'n8n-workflow';

import { listOptions, locator, show, simplifyOption, updatedSince } from './common';

const RESOURCE = 'task';

const priority: INodeProperties = {
	displayName: 'Priority',
	name: 'priority',
	type: 'options',
	default: 'medium',
	options: [
		{ name: 'High', value: 'high' },
		{ name: 'Low', value: 'low' },
		{ name: 'Medium', value: 'medium' },
		{ name: 'Urgent', value: 'urgent' },
	],
};

const status: INodeProperties = {
	displayName: 'Status',
	name: 'status',
	type: 'options',
	default: 'todo',
	options: [
		{ name: 'Blocked', value: 'blocked' },
		{ name: 'Done', value: 'done' },
		{ name: 'In Progress', value: 'in_progress' },
		{ name: 'To Do', value: 'todo' },
	],
};

const assignees: INodeProperties = {
	displayName: 'Assignee Names or IDs',
	name: 'assigneeMemberIds',
	type: 'multiOptions',
	typeOptions: { loadOptionsMethod: 'getMembers' },
	default: [],
	description:
		'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
};

const recordType: INodeProperties = {
	displayName: 'Record Type',
	name: 'entity',
	type: 'options',
	default: 'client',
	options: [
		{ name: 'Client', value: 'client' },
		{ name: 'Contact', value: 'contact' },
		{ name: 'Custom Object Record', value: 'module_record' },
		{ name: 'Deal', value: 'deal' },
	],
};

const optionalFields: INodeProperties[] = [
	assignees,
	{
		displayName: 'Blocked Reason',
		name: 'blockedReason',
		type: 'string',
		default: '',
		description: 'Required when the status is Blocked',
	},
	{
		displayName: 'Description',
		name: 'description',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
	},
	{ displayName: 'Due Date', name: 'dueAt', type: 'dateTime', default: '' },
	{
		displayName: 'Linked Records',
		name: 'links',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Record',
		default: {},
		description: 'The records this task is about. When updating, they replace the current ones.',
		options: [
			{
				displayName: 'Record',
				name: 'records',
				values: [
					{ displayName: 'Record ID', name: 'recordId', type: 'string', default: '' },
					recordType,
				],
			},
		],
	},
	priority,
	status,
];

export const taskDescription: INodeProperties[] = [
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
				description: 'Create a new task',
				action: 'Create a task',
			},
			{ name: 'Get', value: 'get', description: 'Retrieve a task', action: 'Get a task' },
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Retrieve a list of tasks',
				action: 'Get many tasks',
			},
			{ name: 'Update', value: 'update', description: 'Update a task', action: 'Update a task' },
		],
		default: 'create',
	},
	locator({
		displayName: 'Task',
		name: 'taskId',
		searchListMethod: 'searchTasks',
		required: true,
		displayOptions: show(RESOURCE, ['get', 'update']),
	}),
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. Send the proposal',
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
	...listOptions(RESOURCE),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show(RESOURCE, ['getAll']),
		options: [
			assignees,
			priority,
			{
				displayName: 'Search',
				name: 'search',
				type: 'string',
				default: '',
				description: 'Text to look for in the title or description',
			},
			status,
			updatedSince,
		],
	},
	simplifyOption(RESOURCE),
];
