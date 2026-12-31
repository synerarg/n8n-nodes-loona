import type { IDataObject } from 'n8n-workflow';

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

/** n8n hands dates over as text or, from an expression, as a Luxon DateTime. */
function dateText(value: unknown): string {
	if (value instanceof Date) return value.toISOString();
	if (value && typeof value === 'object' && 'toISO' in value) {
		return String((value as { toISO: () => string | null }).toISO() ?? '');
	}
	return String(value ?? '').trim();
}

/** The day as it is written, without moving it to another time zone. */
export function toDay(value: unknown): string {
	const text = dateText(value);
	return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
}

function zoneOffsetMs(instant: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric',
	}).formatToParts(new Date(instant));
	const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
	const asUtc = Date.UTC(
		part('year'),
		part('month') - 1,
		part('day'),
		part('hour'),
		part('minute'),
		part('second'),
	);
	return asUtc - Math.floor(instant / 1000) * 1000;
}

/** An instant in UTC. A date without a time zone is read in the time zone of the workflow. */
export function toInstant(value: unknown, timeZone: string): string {
	const text = dateText(value);
	const iso = text.replace(' ', 'T');
	const hasTime = iso.includes('T');
	if (hasTime && HAS_ZONE.test(iso)) {
		const instant = Date.parse(iso);
		return Number.isNaN(instant) ? text : new Date(instant).toISOString();
	}
	const wallClock = Date.parse(`${hasTime ? iso : `${iso}T00:00:00`}Z`);
	if (Number.isNaN(wallClock)) return text;
	// Twice, because the offset near a daylight saving change depends on the instant itself.
	const guess = wallClock - zoneOffsetMs(wallClock, timeZone);
	return new Date(wallClock - zoneOffsetMs(guess, timeZone)).toISOString();
}

/** The value of a field that can be picked from a list or pasted as an ID. */
export function locatorValue(value: unknown): unknown {
	if (value && typeof value === 'object' && '__rl' in value) {
		return (value as unknown as { value: unknown }).value;
	}
	return value;
}

const snakeCase = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

const DAY_FIELDS = new Set(['expected_close_date']);
const INSTANT_FIELDS = new Set(['due_at', 'next_action_at', 'updated_since']);

/**
 * Turns a collection of the node into API fields. An empty field is left out when creating or filtering; when updating it
 * clears the value in Loona.
 */
export function toApiFields(
	fields: IDataObject,
	options: { timeZone: string; clearEmpty: boolean },
): IDataObject {
	const result: IDataObject = {};
	for (const [name, raw] of Object.entries(fields)) {
		const key = snakeCase(name);
		const value = locatorValue(raw);
		if (value === undefined) continue;
		if (value === '' || value === null) {
			if (options.clearEmpty) result[key] = null;
		} else if (DAY_FIELDS.has(key)) {
			result[key] = toDay(value);
		} else if (INSTANT_FIELDS.has(key)) {
			result[key] = toInstant(value, options.timeZone);
		} else {
			result[key] = value as IDataObject[string];
		}
	}
	return result;
}

/** Splits text such as "SEO, Ads" into a list. */
export function toList(value: unknown): string[] {
	const items = Array.isArray(value) ? value : String(value ?? '').split(',');
	return items.map((item) => String(item).trim()).filter(Boolean);
}
