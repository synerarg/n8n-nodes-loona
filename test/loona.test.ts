import type { IDataObject } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { Loona } from '../nodes/Loona/Loona.node';
import {
	attributeValues,
	getCustomFields,
	getObjectAttributes,
} from '../nodes/Loona/shared/attributes';
import { toDay, toInstant } from '../nodes/Loona/shared/values';
import { fakeContext, type FakeReply, type FakeRequest } from './context';

const node = new Loona();
const created = (): FakeReply => ({ status: 201, body: { data: { id: 'new' } } });
const create = (extra: IDataObject = {}) => ({
	resource: 'contact',
	operation: 'create',
	fullName: 'Jane Cooper',
	...extra,
});
const pick = (value: string) => ({ __rl: true, mode: 'list', value });

describe('create and update', () => {
	it('sends the fields with the names of the API', async () => {
		const context = fakeContext({
			parameters: {
				resource: 'deal',
				operation: 'create',
				title: 'Website',
				additionalFields: {
					amount: 1200,
					stage: pick('lead'),
					clientId: pick(''),
					expectedCloseDate: '2027-01-31T00:00:00',
				},
				customAttributes: {
					value: { 'a1::date': '2027-02-03T00:00:00', 'a2::select': 'Gold', 'a3::text': null },
				},
			},
			reply: created,
		});
		const [[item]] = await node.execute.call(context);
		expect(item).toEqual({ json: { id: 'new' }, pairedItem: { item: 0 } });
		expect(context.requests[0]).toMatchObject({ method: 'POST', url: '/pipeline' });
		expect(context.requests[0].body).toEqual({
			title: 'Website',
			amount: 1200,
			stage: 'lead',
			expected_close_date: '2027-01-31',
			custom_fields: { a1: '2027-02-03', a2: 'Gold' },
		});
	});

	it('clears a field left empty when updating', async () => {
		const context = fakeContext({
			parameters: {
				resource: 'client',
				operation: 'update',
				clientId: pick('c/1'),
				updateFields: { notes: '', services: 'SEO, Ads' },
			},
			reply: created,
		});
		await node.execute.call(context);
		expect(context.requests[0]).toMatchObject({
			method: 'PATCH',
			url: '/clients/c%2F1',
			body: { notes: null, services: ['SEO', 'Ads'] },
		});
	});

	it('matches by email in Create or Update', async () => {
		const context = fakeContext({
			parameters: create({ operation: 'upsert', email: 'jane@example.com' }),
			reply: created,
		});
		await node.execute.call(context);
		expect(context.requests[0].qs).toEqual({ on_conflict: 'email' });
		expect(context.requests[0].body).toEqual({
			full_name: 'Jane Cooper',
			email: 'jane@example.com',
		});
	});

	it('links a task to its records', async () => {
		const context = fakeContext({
			parameters: {
				resource: 'task',
				operation: 'create',
				title: 'Call',
				additionalFields: {
					assigneeMemberIds: ['m1'],
					links: { records: [{ entity: 'deal', recordId: 'd1' }] },
				},
			},
			reply: created,
		});
		await node.execute.call(context);
		expect(context.requests[0].body).toEqual({
			title: 'Call',
			assignee_member_ids: ['m1'],
			links: [{ entity: 'deal', record_id: 'd1' }],
		});
	});
});

describe('events', () => {
	const send = async (parameters: IDataObject) => {
		const context = fakeContext({
			parameters: {
				resource: 'event',
				operation: 'send',
				event: pick('demo.booked'),
				...parameters,
			},
			reply: () => ({ status: 202, body: { accepted: true, event: 'demo.booked', run_ids: [] } }),
		});
		await node.execute.call(context);
		return context.requests[0].body;
	};

	it('sends the mapped fields and the record it is about', async () => {
		const body = await send({
			dataMode: 'fields',
			eventFields: { value: { 'day::date': '2027-01-31T10:00:00', 'seats::number': 3 } },
			additionalFields: { contactId: pick('c1') },
		});
		expect(body).toEqual({
			event: 'demo.booked',
			payload: { day: '2027-01-31', seats: 3 },
			contact_id: 'c1',
		});
	});

	it('explains a JSON that is not an object', async () => {
		await expect(send({ dataMode: 'json', eventJson: '[1]' })).rejects.toThrow(
			'must be a JSON object',
		);
		expect(await send({ dataMode: 'json', eventJson: '{"a":1}' })).toMatchObject({
			payload: { a: 1 },
		});
	});
});

describe('idempotency', () => {
	const keys = async (options: IDataObject = {}, parameters: IDataObject = {}) => {
		const context = fakeContext({ parameters: create(parameters), reply: created, ...options });
		await node.execute.call(context);
		return context.requests.map(({ headers }: FakeRequest) => headers['Idempotency-Key']);
	};

	it('repeats the key on a retry and changes it per item and per loop', async () => {
		const [first, second] = await keys({ items: 2 });
		expect(first).toMatch(/^n8n-[0-9a-f]{64}$/);
		expect(second).not.toBe(first);
		expect(await keys()).toEqual([first]);
		expect(await keys({ runIndex: 1 })).not.toEqual([first]);
	});

	it('tells apart the calls of an AI agent by their data', async () => {
		const tool = { nodeType: '@loona-crm/n8n-nodes-loona.loonaTool' };
		expect(await keys(tool, { fullName: 'A' })).not.toEqual(await keys(tool, { fullName: 'B' }));
	});
});

describe('get many', () => {
	const rows = (from: number, to: number) =>
		Array.from({ length: Math.max(0, to - from) }, (_, index) => ({ id: `r${from + index}` }));

	it('reads every page with an offset', async () => {
		const context = fakeContext({
			parameters: {
				...create(),
				operation: 'getAll',
				returnAll: true,
				simplify: false,
				filters: {},
			},
			reply: ({ qs }) => ({
				body: { data: rows(Number(qs?.offset), Math.min(250, Number(qs?.offset) + 100)) },
			}),
		});
		const [items] = await node.execute.call(context);
		expect(items).toHaveLength(250);
		expect(context.requests).toHaveLength(3);
	});

	it('follows the cursor in custom objects and stops at the limit', async () => {
		const context = fakeContext({
			parameters: {
				resource: 'customObject',
				operation: 'getAll',
				customObject: pick('cars'),
				returnAll: false,
				limit: 150,
				simplify: true,
				filters: {},
			},
			reply: ({ qs }) => ({
				body: {
					data: qs?.cursor ? rows(100, 100 + Number(qs.limit)) : rows(0, 100),
					pagination: { limit: 100, next_cursor: 'next' },
				},
			}),
		});
		const [items] = await node.execute.call(context);
		expect(items).toHaveLength(150);
		expect(context.requests.map(({ url }: FakeRequest) => url)).toEqual([
			'/modules/cars/records',
			'/modules/cars/records',
		]);
		expect(context.requests[1].qs).toEqual({ limit: 50, cursor: 'next' });
	});
});

describe('errors', () => {
	const failWith = async (reply: FakeReply, continueOnFail = false) =>
		await node.execute.call(
			fakeContext({ parameters: create(), reply: () => reply, continueOnFail }),
		);

	it('names the missing scope and never shows the message of the API', async () => {
		const reply = {
			status: 403,
			body: {
				error: 'insufficient_scope',
				message: 'Falta el permiso',
				required_scope: 'contacts:write',
			},
		};
		const error = await failWith(reply).catch((caught) => caught);
		expect(error.message).toBe('The API token is missing the "contacts:write" scope');
		expect(JSON.stringify(error)).not.toContain('Falta');
	});

	it('names the rejected fields', async () => {
		const body = { error: 'invalid_body', details: { email: ['Email inválido'] } };
		const error = await failWith({ status: 400, body }).catch((caught) => caught);
		expect(error.description).toBe('Check these fields: email');
	});

	it('says how long to wait', async () => {
		const reply = {
			status: 429,
			body: { error: 'rate_limited' },
			headers: { 'retry-after': '12' },
		};
		await expect(failWith(reply)).rejects.toThrow('Try again in 12 seconds');
	});

	it('goes on with the next item when the node is set to continue', async () => {
		const [items] = await failWith({ status: 404, body: { error: 'not_found' } }, true);
		expect(items).toEqual([
			{ json: { error: 'Loona did not find the record' }, pairedItem: { item: 0 } },
		]);
	});
});

describe('custom attributes', () => {
	const field = (id: string, field_type: string, extra = {}) => ({
		id,
		label: id,
		field_type,
		options: [],
		locked: false,
		...extra,
	});

	it('hides what the API does not write', async () => {
		const context = fakeContext({
			parameters: create(),
			reply: () => ({
				body: {
					data: [
						field('a', 'text'),
						field('b', 'select', { options: ['X'] }),
						field('c', 'formula'),
						field('d', 'record'),
						field('e', 'ai', { locked: true }),
					],
				},
			}),
		});
		const { fields } = await getCustomFields.call(context);
		expect(fields.map(({ id, type }) => [id, type])).toEqual([
			['a::text', 'string'],
			['b::select', 'options'],
		]);
	});

	it('shows people by name, or asks for the ID without the scope', async () => {
		const load = async (members: FakeReply) => {
			const context = fakeContext({
				parameters: create(),
				reply: ({ url }) =>
					url === '/members' ? members : { body: { data: [field('a', 'user')] } },
			});
			return (await getCustomFields.call(context)).fields[0];
		};
		const members = { body: { data: [{ id: 'm1', name: 'Ana', email: 'ana@example.com' }] } };
		expect(await load(members)).toMatchObject({ type: 'options', displayName: 'a' });
		const denied = { status: 403, body: { error: 'insufficient_scope' } };
		expect(await load(denied)).toMatchObject({ type: 'string', displayName: 'a (member ID)' });
	});

	it('leaves the built-in attributes of a custom object to their own fields', async () => {
		const attribute = { label: 'x', required: true, options: [], relation: null };
		const context = fakeContext({
			parameters: { operation: 'create', customObject: pick('cars') },
			reply: () => ({
				body: {
					data: {
						attributes: [
							{ ...attribute, id: null, key: 'title', type: 'text' },
							{ ...attribute, id: '1', key: 'color', type: 'text' },
							{
								...attribute,
								id: '2',
								key: 'back',
								type: 'record',
								relation: { multi: true, mirror: true },
							},
						],
					},
				},
			}),
		});
		const { fields } = await getObjectAttributes.call(context);
		expect(fields).toMatchObject([{ id: 'color::text', required: true }]);
	});

	it('reads the lists, objects and booleans that n8n hands over as text', () => {
		const mapped = {
			value: {
				'a::multiselect': '["X","Y"]',
				'b::multiselect': 'X, Y',
				'c::daterange': '{"start":"2027-01-01"}',
				'd::checkbox': 'false',
				'e::text': '[draft]',
				'f::record': 'r1',
			},
		} as never;
		expect(attributeValues(mapped, { timeZone: 'UTC', clearEmpty: false })).toEqual({
			a: ['X', 'Y'],
			b: ['X', 'Y'],
			c: { start: '2027-01-01' },
			d: false,
			e: '[draft]',
			f: 'r1',
		});
	});

	it('clears an emptied attribute only when updating', () => {
		const mapped = { value: { 'a::text': '', 'b::text': null } } as never;
		expect(attributeValues(mapped, { timeZone: 'UTC', clearEmpty: true })).toEqual({ a: null });
		expect(attributeValues(mapped, { timeZone: 'UTC', clearEmpty: false })).toEqual({});
	});
});

describe('dates', () => {
	it('keeps the day as written', () => {
		expect(toDay('2027-01-31T23:30:00-03:00')).toBe('2027-01-31');
	});

	it('reads a date without a zone in the time zone of the workflow', () => {
		expect(toInstant('2027-01-31T09:00:00', 'America/Argentina/Buenos_Aires')).toBe(
			'2027-01-31T12:00:00.000Z',
		);
		expect(toInstant('2027-07-01T09:00:00', 'America/New_York')).toBe('2027-07-01T13:00:00.000Z');
		expect(toInstant('2027-01-31T09:00:00+02:00', 'UTC')).toBe('2027-01-31T07:00:00.000Z');
	});
});
