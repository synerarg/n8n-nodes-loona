import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	IPollFunctions,
} from 'n8n-workflow';

import { loonaApiError, type ApiErrorBody } from './errors';

export type LoonaContext = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

export const PAGE_SIZE = 100;

export interface LoonaRequest {
	method?: IHttpRequestMethods;
	path: string;
	qs?: IDataObject;
	body?: IDataObject;
	headers?: IDataObject;
	itemIndex?: number;
}

export interface LoonaResponse<T = IDataObject> {
	data: T;
	pagination?: { total?: number; limit: number; offset?: number; next_cursor?: string | null };
	[key: string]: unknown;
}

interface FullResponse {
	statusCode: number;
	headers: Record<string, string | undefined>;
	body: unknown;
}

/** One request to the public API. `serverTime` is Loona's clock, which the trigger needs. */
export async function loonaRequestWithTime<T = IDataObject>(
	context: LoonaContext,
	request: LoonaRequest,
): Promise<{ response: LoonaResponse<T>; serverTime: number }> {
	const { baseUrl } = await context.getCredentials<{ baseUrl: string }>('loonaApi');
	const full = (await context.helpers.httpRequestWithAuthentication.call(context, 'loonaApi', {
		method: request.method ?? 'GET',
		baseURL: baseUrl,
		url: request.path,
		qs: request.qs,
		body: request.body,
		headers: { Accept: 'application/json', ...request.headers },
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as FullResponse;

	const body = full.body && typeof full.body === 'object' ? full.body : {};
	if (full.statusCode < 200 || full.statusCode >= 300) {
		throw loonaApiError(context.getNode(), full.statusCode, body as ApiErrorBody, {
			retryAfter: full.headers['retry-after'],
			itemIndex: request.itemIndex,
		});
	}
	const serverTime = Date.parse(full.headers.date ?? '');
	return {
		response: body as LoonaResponse<T>,
		serverTime: Number.isNaN(serverTime) ? Date.now() : serverTime,
	};
}

export async function loonaRequest<T = IDataObject>(
	context: LoonaContext,
	request: LoonaRequest,
): Promise<LoonaResponse<T>> {
	return (await loonaRequestWithTime<T>(context, request)).response;
}

/** Reads a list until `max` records. Custom objects page with a cursor and the rest with an offset. */
export async function loonaRequestAll(
	context: LoonaContext,
	request: LoonaRequest,
	options: { max?: number; paging: 'offset' | 'cursor' },
): Promise<IDataObject[]> {
	const max = options.max ?? Number.POSITIVE_INFINITY;
	const byId = new Map<unknown, IDataObject>();
	let offset = 0;
	let cursor: string | undefined;

	while (byId.size < max) {
		const limit = Math.min(PAGE_SIZE, max - byId.size);
		const position: IDataObject =
			options.paging === 'cursor' ? (cursor ? { cursor } : {}) : { offset };
		const page = await loonaRequest<IDataObject[]>(context, {
			...request,
			qs: { ...request.qs, limit, ...position },
		});
		// A record created while reading shifts the pages and shows up twice.
		for (const row of page.data) byId.set(row.id ?? byId.size, row);

		offset += page.data.length;
		cursor = page.pagination?.next_cursor ?? undefined;
		const isLast = options.paging === 'cursor' ? !cursor : page.data.length < limit;
		if (isLast) break;
	}
	return [...byId.values()].slice(0, max);
}

/** A user-supplied value inside a URL path. */
export function pathSegment(value: string): string {
	return encodeURIComponent(value).replace(/\./g, '%2E');
}
