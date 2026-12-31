import type { IDataObject } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { LoonaTrigger } from '../nodes/LoonaTrigger/LoonaTrigger.node';
import { timeKey } from '../nodes/LoonaTrigger/polling';
import { fakeContext, type FakeReply, type FakeRequest } from './context';

const trigger = new LoonaTrigger();

interface Row extends IDataObject {
	id: string;
	created_at: string;
	updated_at: string;
}

const row = (id: string, created: string, updated = created): Row => ({
	id,
	created_at: created,
	updated_at: updated,
});

/** The lists of the API: newest first, or oldest change first with `updated_since`. */
function api(rows: Row[]) {
	return ({ qs = {} }: FakeRequest): FakeReply => {
		const since = qs.updated_since as string | undefined;
		const field = since ? 'updated_at' : 'created_at';
		const sorted = rows
			.filter((item) => !since || timeKey(item.updated_at) >= timeKey(since))
			.sort((a, b) => {
				const order = timeKey(a[field]).localeCompare(timeKey(b[field]));
				return (since ? order : -order) || a.id.localeCompare(b.id);
			});
		const offset = Number(qs.offset ?? 0);
		return { body: { data: sorted.slice(offset, offset + Number(qs.limit)) } };
	};
}

const START = '2027-01-01T11:00:00.000Z';
const marked = (event: string) => ({ mark: { source: event, at: START, seen: [] as string[] } });

async function poll(
	event: string,
	reply: (request: FakeRequest) => FakeReply,
	staticData: IDataObject,
	mode = 'trigger',
	workflowId: string = crypto.randomUUID(),
) {
	const context = fakeContext({
		parameters: { event, simplify: false },
		reply,
		staticData,
		mode,
		workflowId,
	});
	const result = await trigger.poll.call(context);
	return {
		ids: (result?.[0] ?? []).map(({ json }) => json.id as string),
		requests: context.requests,
	};
}

describe.each(['contact.created', 'contact.updated'])('%s', (event) => {
	it('starts from now without delivering what was there', async () => {
		const state: IDataObject = {};
		expect((await poll(event, api([row('old', START)]), state)).ids).toEqual([]);
		expect(state.mark).toMatchObject({ at: '2027-01-01T12:00:00.000Z', seen: [] });
	});

	it('delivers 250 records saved at once, one time each', async () => {
		const rows = Array.from({ length: 250 }, (_, index) =>
			row(`r${String(index).padStart(3, '0')}`, '2027-01-01T11:30:00.123456+00:00'),
		);
		const state = marked(event);
		const { ids } = await poll(event, api(rows), state);
		expect(new Set(ids).size).toBe(250);
		expect(ids).toHaveLength(250);
		expect((await poll(event, api(rows), state)).ids).toEqual([]);

		rows.push(row('later', '2027-01-01T11:30:00.123456+00:00'));
		expect((await poll(event, api(rows), state)).ids).toEqual(['later']);
	});

	it('delivers 250 records saved one after another, in order', async () => {
		const rows = Array.from({ length: 250 }, (_, index) =>
			row(`r${index}`, new Date(Date.parse(START) + (index + 1) * 1000).toISOString()),
		);
		const { ids } = await poll(event, api(rows), marked(event));
		expect(ids).toEqual(rows.map(({ id }) => id));
	});

	it('keeps the mark when a page fails', async () => {
		const rows = Array.from({ length: 250 }, (_, index) =>
			row(`r${index}`, new Date(Date.parse(START) + (index + 1) * 1000).toISOString()),
		);
		const state = marked(event);
		let calls = 0;
		const failing = (request: FakeRequest) =>
			++calls === 2 ? { status: 429, body: { error: 'rate_limited' } } : api(rows)(request);
		await expect(poll(event, failing, state)).rejects.toThrow('too many requests');
		expect(state).toEqual(marked(event));
		expect((await poll(event, api(rows), state)).ids).toHaveLength(250);
	});

	it('leaves a record that was just saved for the next poll', async () => {
		const state = marked(event);
		const rows = [row('settled', '2027-01-01T11:59:50Z'), row('fresh', '2027-01-01T11:59:58Z')];
		expect((await poll(event, api(rows), state)).ids).toEqual(['settled']);
		expect((state.mark as IDataObject).at).toBe('2027-01-01T11:59:50Z');
	});

	it('keeps what was saved between the activation and the first scheduled poll', async () => {
		// n8n drops the static data of the poll it makes while activating.
		await poll(event, api([]), {}, 'trigger', `activated-${event}`);
		const rows = [row('between', '2027-01-01T12:00:30Z')];
		const later = (request: FakeRequest) => ({
			...api(rows)(request),
			headers: { date: 'Fri, 01 Jan 2027 12:01:00 GMT' },
		});
		const { ids } = await poll(event, later, {}, 'trigger', `activated-${event}`);
		expect(ids).toEqual(['between']);
	});

	it('returns the newest record when testing by hand', async () => {
		const rows = [row('a', START), row('b', '2027-01-01T11:30:00Z')];
		const state: IDataObject = {};
		expect((await poll(event, api(rows), state, 'manual')).ids).toEqual(['b']);
		expect(state).toEqual({});
	});
});

it('Created ignores an update and Created or Updated delivers it', async () => {
	const rows = [row('edited', '2026-12-01T00:00:00Z', '2027-01-01T11:30:00Z')];
	expect((await poll('client.created', api(rows), marked('client.created'))).ids).toEqual([]);
	expect((await poll('client.updated', api(rows), marked('client.updated'))).ids).toEqual([
		'edited',
	]);
});

it('starts over when the event changes', async () => {
	const state = marked('client.created');
	const rows = [row('new', '2027-01-01T11:30:00Z')];
	expect((await poll('deal.created', api(rows), state)).ids).toEqual([]);
	expect(state.mark.source).toBe('deal.created');
});
