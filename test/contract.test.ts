import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import contract from '../contract.json';
import { Loona } from '../nodes/Loona/Loona.node';
import { SIMPLE_FIELDS } from '../nodes/Loona/shared/simplify';

const { properties } = new Loona().description;
const snake = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

function shown(resource: string, operation: string): INodeProperties[] {
	return properties.filter(({ displayOptions }) => {
		const show = displayOptions?.show;
		return show?.resource?.includes(resource) && show.operation?.includes(operation);
	});
}

function fieldsOf(resource: string, operation: string, collection: string): INodeProperties[] {
	const found = shown(resource, operation).find(({ name }) => name === collection);
	return (found?.options ?? []) as INodeProperties[];
}

const mapperField = (resource: string, operation: string) =>
	shown(resource, operation).some(({ type }) => type === 'resourceMapper')
		? [resource === 'customObject' ? 'values' : 'custom_fields']
		: [];

describe('contract.json says what the node sends and reads', () => {
	it.each(Object.entries(contract.resources))('%s', (resource, expected) => {
		const names = (operation: string, collection: string) =>
			fieldsOf(resource, operation, collection).map(({ name }) => snake(name));

		expect(
			[...names('create', 'additionalFields'), ...mapperField(resource, 'create')].sort(),
		).toEqual([...expected.create].sort());
		expect([...names('update', 'updateFields'), ...mapperField(resource, 'update')].sort()).toEqual(
			[...expected.update].sort(),
		);
		const paging = resource === 'customObject' ? ['limit', 'cursor'] : ['limit', 'offset'];
		expect([...names('getAll', 'filters'), ...paging].sort()).toEqual([...expected.filters].sort());
		expect(SIMPLE_FIELDS[resource]).toEqual(expected.read);
		expect(expected.read.length).toBeLessThanOrEqual(10);

		for (const [field, values] of Object.entries(expected.options)) {
			const property = fieldsOf(resource, 'create', 'additionalFields').find(
				({ name }) => snake(name) === field,
			);
			const options = (property?.options ?? []) as INodePropertyOptions[];
			expect(options.map(({ value }) => value).sort()).toEqual([...values].sort());
		}
	});

	it('never uses the endpoints that need an admin token', () => {
		expect(JSON.stringify(contract)).not.toMatch(/webhooks|api-keys/);
	});
});
