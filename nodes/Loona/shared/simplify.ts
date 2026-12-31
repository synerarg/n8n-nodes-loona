import type { IDataObject } from 'n8n-workflow';

/** The fields that Simplify keeps: ten at most, as the n8n guidelines ask. */
export const SIMPLE_FIELDS: Record<string, string[]> = {
	contact: [
		'id',
		'full_name',
		'email',
		'phone',
		'role_title',
		'source',
		'custom_fields',
		'created_at',
		'updated_at',
	],
	client: [
		'id',
		'name',
		'email',
		'phone',
		'status',
		'monthly_value',
		'owner_member_id',
		'custom_fields',
		'created_at',
		'updated_at',
	],
	deal: [
		'id',
		'title',
		'stage',
		'amount',
		'expected_close_date',
		'client_id',
		'contact_id',
		'owner_member_id',
		'custom_fields',
		'updated_at',
	],
	task: [
		'id',
		'title',
		'status',
		'priority',
		'due_at',
		'completed_at',
		'assignees',
		'linked_records',
		'created_at',
		'updated_at',
	],
	customObject: ['id', 'title', 'stage', 'values', 'created_at', 'updated_at'],
};

export function simplify(resource: string, record: IDataObject): IDataObject {
	const fields = SIMPLE_FIELDS[resource] ?? [];
	return Object.fromEntries(
		fields.filter((field) => field in record).map((field) => [field, record[field]]),
	);
}
