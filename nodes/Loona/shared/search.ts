import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodePropertyOptions,
} from 'n8n-workflow';

import { loonaRequest, loonaRequestAll, PAGE_SIZE, pathSegment } from './transport';
import { locatorValue } from './values';

const matches = (filter: string | undefined, ...texts: Array<string | null | undefined>) =>
	!filter || texts.some((text) => text?.toLowerCase().includes(filter.toLowerCase()));

/** A page of a list that Loona searches by itself. */
async function searchRecords(
	context: ILoadOptionsFunctions,
	path: string,
	label: (row: IDataObject) => string,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const offset = Number(paginationToken ?? 0);
	const { data } = await loonaRequest<IDataObject[]>(context, {
		path,
		qs: { limit: PAGE_SIZE, offset, ...(filter ? { search: filter } : {}) },
	});
	return {
		results: data.map((row) => ({ name: label(row), value: String(row.id) })),
		paginationToken: data.length === PAGE_SIZE ? String(offset + PAGE_SIZE) : undefined,
	};
}

export async function searchContacts(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const label = (row: IDataObject) =>
		row.email ? `${row.full_name} (${row.email})` : String(row.full_name);
	return await searchRecords(this, '/contacts', label, filter, paginationToken);
}

export async function searchClients(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const label = (row: IDataObject) => String(row.name ?? row.email ?? row.id);
	return await searchRecords(this, '/clients', label, filter, paginationToken);
}

export async function searchDeals(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	return await searchRecords(
		this,
		'/pipeline',
		(row) => String(row.title),
		filter,
		paginationToken,
	);
}

export async function searchTasks(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	return await searchRecords(this, '/tasks', (row) => String(row.title), filter, paginationToken);
}

export async function searchStages(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const { data } = await loonaRequest<Array<{ key: string; label: string }>>(this, {
		path: '/pipeline/stages',
	});
	return {
		results: data
			.filter((stage) => matches(filter, stage.label, stage.key))
			.map((stage) => ({ name: stage.label, value: stage.key })),
	};
}

export async function loadMembers(context: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const members = await loonaRequestAll(context, { path: '/members' }, { paging: 'offset' });
	return members.map((member) => ({
		name: String(member.name ?? member.email),
		value: String(member.id),
		description: String(member.email ?? ''),
	}));
}

export async function getMembers(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await loadMembers(this);
}

export async function searchMembers(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const members = await loadMembers(this);
	return {
		results: members
			.filter((member) => matches(filter, member.name, member.description))
			.map(({ name, value }) => ({ name, value: String(value) })),
	};
}

export async function searchEvents(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const { data } = await loonaRequest<Array<{ key: string; label: string }>>(this, {
		path: '/events',
	});
	return {
		results: data
			.filter((event) => matches(filter, event.label, event.key))
			.map((event) => ({ name: event.label, value: event.key })),
	};
}

interface LoonaObject {
	slug: string;
	kind: string;
	name_plural: string;
	stages: Array<{ key: string; label: string }>;
}

export async function searchCustomObjects(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const { data } = await loonaRequest<LoonaObject[]>(this, { path: '/modules' });
	return {
		results: data
			.filter(
				(object) => object.kind === 'custom' && matches(filter, object.name_plural, object.slug),
			)
			.map((object) => ({ name: object.name_plural, value: object.slug })),
	};
}

function chosenObject(context: ILoadOptionsFunctions): string {
	const value = context.getNodeParameter('customObject', undefined, { extractValue: true });
	return String(locatorValue(value) ?? '');
}

export async function searchObjectStages(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const slug = chosenObject(this);
	if (!slug) return { results: [] };
	const { data } = await loonaRequest<LoonaObject>(this, { path: `/modules/${pathSegment(slug)}` });
	return {
		results: data.stages
			.filter((stage) => matches(filter, stage.label, stage.key))
			.map((stage) => ({ name: stage.label, value: stage.key })),
	};
}

export async function searchObjectRecords(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const slug = chosenObject(this);
	if (!slug) return { results: [] };
	const { data, pagination } = await loonaRequest<IDataObject[]>(this, {
		path: `/modules/${pathSegment(slug)}/records`,
		qs: {
			limit: PAGE_SIZE,
			...(filter ? { search: filter } : {}),
			...(paginationToken ? { cursor: paginationToken } : {}),
		},
	});
	return {
		results: data.map((row) => ({ name: String(row.title), value: String(row.id) })),
		paginationToken: pagination?.next_cursor ?? undefined,
	};
}
