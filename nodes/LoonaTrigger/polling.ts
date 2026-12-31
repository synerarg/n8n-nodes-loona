import type { IDataObject } from 'n8n-workflow';

import { loonaRequestWithTime, PAGE_SIZE, type LoonaContext } from '../Loona/shared/transport';

/** How far the trigger has read: a moment and the records of that exact moment it already delivered. */
export interface Mark extends IDataObject {
	source: string;
	at: string;
	seen: string[];
}

/**
 * Records younger than this wait for the next poll. Two records saved at the same time can become visible in the
 * opposite order, and reading the later one first would leave the other behind the mark.
 */
const SETTLE_MS = 5000;

/** Rows re-read between pages, so that records deleted meanwhile do not make the next page skip any. */
const OVERLAP = 5;

/** A key that sorts like the instant. Postgres has microseconds, which `Date` would drop. */
export function timeKey(value: unknown): string {
	const text = String(value ?? '');
	const instant = Date.parse(text);
	if (Number.isNaN(instant)) return '';
	const fraction = /\.(\d+)/.exec(text)?.[1] ?? '';
	return `${new Date(instant).toISOString().slice(0, 19)}.${fraction.padEnd(6, '0').slice(0, 6)}`;
}

/** The mark of a workflow that was just activated: nothing from before is delivered. */
export async function startMark(
	context: LoonaContext,
	path: string,
	source: string,
): Promise<Mark> {
	const { serverTime } = await loonaRequestWithTime(context, { path, qs: { limit: 1 } });
	return { source, at: new Date(serverTime).toISOString(), seen: [] };
}

interface Reading {
	rows: IDataObject[];
	mark: Mark;
}

class Collector {
	private readonly rows = new Map<string, IDataObject>();

	private readonly from: string;

	private readonly seen: Set<string>;

	private limit = '';

	constructor(
		private readonly mark: Mark,
		private readonly field: 'created_at' | 'updated_at',
	) {
		this.from = timeKey(mark.at);
		this.seen = new Set(mark.seen);
	}

	/** The first page sets the limit for the whole reading. */
	settle(serverTime: number) {
		this.limit ||= timeKey(new Date(serverTime - SETTLE_MS).toISOString());
	}

	add(row: IDataObject): 'old' | 'taken' | 'recent' {
		const at = timeKey(row[this.field]);
		if (at > this.limit) return 'recent';
		if (at < this.from) return 'old';
		if (at === this.from && this.seen.has(String(row.id))) return 'taken';
		this.rows.set(String(row.id), row);
		return 'taken';
	}

	finish(): Reading {
		const rows = [...this.rows.values()].sort((a, b) =>
			timeKey(a[this.field]) < timeKey(b[this.field]) ? -1 : 1,
		);
		if (rows.length === 0) return { rows, mark: this.mark };
		const last = rows[rows.length - 1][this.field];
		const lastKey = timeKey(last);
		const seen = rows
			.filter((row) => timeKey(row[this.field]) === lastKey)
			.map(({ id }) => String(id));
		const previous = lastKey === this.from ? this.mark.seen : [];
		return { rows, mark: { ...this.mark, at: String(last), seen: [...previous, ...seen] } };
	}
}

/** New records: the list comes newest first, so it is read until it crosses the mark. */
export async function readCreated(
	context: LoonaContext,
	path: string,
	mark: Mark,
): Promise<Reading> {
	const collector = new Collector(mark, 'created_at');
	for (let offset = 0; ; offset += PAGE_SIZE - OVERLAP) {
		const { response, serverTime } = await loonaRequestWithTime<IDataObject[]>(context, {
			path,
			qs: { limit: PAGE_SIZE, offset },
		});
		collector.settle(serverTime);
		const states = response.data.map((row) => collector.add(row));
		if (states.includes('old') || response.data.length < PAGE_SIZE) return collector.finish();
	}
}

/**
 * New and changed records: `updated_since` returns the oldest change first. Each page starts from the last change read
 * instead of an offset, because a record that changes meanwhile moves to the end and would shift the pages.
 */
export async function readUpdated(
	context: LoonaContext,
	path: string,
	mark: Mark,
): Promise<Reading> {
	const collector = new Collector(mark, 'updated_at');
	let since = mark.at;
	let offset = 0;
	for (;;) {
		const { response, serverTime } = await loonaRequestWithTime<IDataObject[]>(context, {
			path,
			qs: { limit: PAGE_SIZE, offset, updated_since: since },
		});
		collector.settle(serverTime);
		const states = response.data.map((row) => collector.add(row));
		if (states.includes('recent') || response.data.length < PAGE_SIZE) return collector.finish();

		const last = String(response.data[response.data.length - 1].updated_at);
		if (timeKey(last) > timeKey(since)) {
			since = last;
			offset = 0;
		} else {
			// A whole page of the same moment, such as an import: only the offset can move on.
			offset += PAGE_SIZE;
		}
	}
}
