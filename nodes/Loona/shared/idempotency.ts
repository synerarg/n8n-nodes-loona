import { createHash } from 'crypto';
import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

/**
 * The same key for every retry of one item, so Loona returns the record it already created instead of creating another.
 * The run index is part of it because a node inside a loop runs many times in the same execution.
 */
export function idempotencyKey(
	context: IExecuteFunctions,
	itemIndex: number,
	body: IDataObject,
): string {
	const node = context.getNode();
	const runIndex = context.evaluateExpression('{{ $runIndex }}', itemIndex) as number;
	const parts = [context.getInstanceId(), context.getExecutionId(), node.id, runIndex, itemIndex];
	// An AI agent can call the tool several times in one run: the data tells those calls apart.
	if (node.type.endsWith('Tool')) parts.push(JSON.stringify(body));
	return `n8n-${createHash('sha256').update(parts.join('|')).digest('hex')}`;
}
