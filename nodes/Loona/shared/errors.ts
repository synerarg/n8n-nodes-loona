import type { IDataObject, INode, JsonObject } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export interface ApiErrorBody {
	error?: string;
	required_scope?: string;
	violations?: unknown;
	details?: unknown;
}

interface Explanation {
	message: string;
	description?: string;
}

/** The names of the fields Loona rejected. Its messages are in Spanish, so they are not shown. */
function rejectedFields(body: ApiErrorBody): string[] {
	const { details } = body;
	return details && typeof details === 'object' && !Array.isArray(details)
		? Object.keys(details)
		: [];
}

function checkFields(body: ApiErrorBody, fallback: string): string {
	const fields = rejectedFields(body);
	return fields.length > 0 ? `Check these fields: ${fields.join(', ')}` : fallback;
}

const NOT_FOUND: Record<string, string> = {
	owner_not_found: 'The owner does not exist or is not an active member of the workspace',
	assignee_not_found: 'An assignee does not exist or is not an active member of the workspace',
	client_not_found: 'The client does not exist in this workspace',
	contact_not_found: 'The contact does not exist in this workspace',
	stage_not_found: 'The stage does not exist',
};

/** Explains an API error in English from its code. Loona's own `message` is never shown. */
export function explainError(status: number, body: ApiErrorBody, retryAfter?: string): Explanation {
	const code = body.error ?? '';
	switch (code) {
		case 'unauthorized':
			return {
				message: 'Loona did not accept the API token',
				description:
					'The token may be incomplete, expired or revoked. Create a new one in Loona under Settings → Developers and update the credential.',
			};
		case 'insufficient_scope':
			return {
				message: body.required_scope
					? `The API token is missing the "${body.required_scope}" scope`
					: 'The API token is missing a scope',
				description: 'Create a token with that scope in Loona under Settings → Developers.',
			};
		case 'insufficient_access':
			return {
				message: 'The person who created the API token cannot do this in Loona',
				description:
					'Ask a workspace admin to change their role, or use a token created by someone else.',
			};
		case 'plan_limit_reached':
			return {
				message: 'The workspace reached a limit of its Loona plan',
				description: 'Check the usage in Loona under Settings → Usage, or change the plan.',
			};
		case 'workspace_locked':
			return {
				message: 'The Loona workspace is locked',
				description: 'An owner can unlock it from Loona under Settings → Plans.',
			};
		case 'rule_violation':
			return {
				message: 'A rule of the Loona workspace does not allow this change',
				description:
					'Review the rules and required attributes of this object in Loona, then complete the missing data.',
			};
		case 'invalid_custom_field':
		case 'invalid_value':
			return {
				message: 'A custom attribute has a value that Loona does not accept',
				description: checkFields(body, 'Check that each value matches the type of its attribute.'),
			};
		case 'invalid_body':
		case 'invalid_query':
		case 'invalid_payload':
			return {
				message: 'Loona did not accept some of the values',
				description: checkFields(body, 'Check the format of each field.'),
			};
		case 'invalid_id':
			return {
				message: 'The ID is not valid',
				description: 'Pick the record from the list or paste its full ID.',
			};
		case 'uniqueness_conflict':
			return {
				message: 'Another record already has this value in an attribute that must be unique',
				description: checkFields(body, 'Update the existing record instead.'),
			};
		case 'standard_object':
			return {
				message: 'This is a standard Loona object, not a custom one',
				description: 'Use the Client, Contact, Deal or Task resource instead.',
			};
		case 'unknown_event':
			return {
				message: 'The event does not exist in this workspace',
				description:
					'Create it in Loona under Workflows → Custom events, or pick another one from the list.',
			};
		case 'stage_not_open':
		case 'no_open_stage':
			return {
				message: 'The deal cannot start in this stage',
				description: 'Pick an open stage of the pipeline.',
			};
		case 'rate_limited':
			return {
				message: retryAfter
					? `Loona received too many requests. Try again in ${retryAfter} seconds`
					: 'Loona received too many requests. Try again in a minute',
				description:
					'Use a Loop Over Items node with a Wait node to spread the requests, or turn on Retry On Fail.',
			};
		case 'idempotency_key_reused':
			return {
				message: 'This retry sent different data than the first attempt',
				description:
					'Loona may have created the record on the first attempt. Check it before running the workflow again.',
			};
		case 'idempotency_in_progress':
			return {
				message: 'The first attempt is still running in Loona',
				description: 'Wait a few seconds and try again.',
			};
		case 'idempotency_interrupted':
			return {
				message: 'The first attempt was interrupted and Loona cannot tell if it finished',
				description: 'Check in Loona if the record exists before running the workflow again.',
			};
		case 'not_found':
			return {
				message: 'Loona did not find the record',
				description: 'It may have been deleted, or the API token has no access to it.',
			};
	}
	if (NOT_FOUND[code]) {
		return { message: NOT_FOUND[code], description: 'Pick it from the list or paste its full ID.' };
	}
	if (status >= 500) {
		return {
			message: 'Loona is not available right now',
			description: 'Try again in a few minutes, or turn on Retry On Fail.',
		};
	}
	return {
		message: 'Loona could not complete the request',
		description: `Status ${status}${code ? `, code "${code}"` : ''}.`,
	};
}

export function loonaApiError(
	node: INode,
	status: number,
	body: ApiErrorBody,
	options: { retryAfter?: string; itemIndex?: number } = {},
): NodeApiError {
	const { message, description } = explainError(status, body, options.retryAfter);
	// n8n shows this object in the error details, so it carries the code but not the Spanish message.
	const safe: IDataObject = { code: body.error ?? 'unknown', status };
	if (body.required_scope) safe.required_scope = body.required_scope;
	const fields = rejectedFields(body);
	if (fields.length > 0) safe.fields = fields;
	return new NodeApiError(node, safe as JsonObject, {
		message,
		description,
		httpCode: String(status),
		itemIndex: options.itemIndex,
	});
}
