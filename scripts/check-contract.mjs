// Compares contract.json with the public OpenAPI document of Loona, so an API change shows up here first.
import { readFileSync } from 'node:fs';

const source = process.argv[2] ?? 'https://loona.com.ar/api/v1/openapi.json';
const contract = JSON.parse(readFileSync(new URL('../contract.json', import.meta.url), 'utf8'));
const response = await fetch(source);
if (!response.ok) throw new Error(`${source} answered ${response.status}`);
const spec = await response.json();
const problems = [];

const resolve = (schema) => {
	const name = schema?.$ref?.split('/').pop();
	return name ? resolve(spec.components.schemas[name]) : (schema ?? {});
};
const fieldsOf = (schema) => {
	const { properties = {}, allOf = [], anyOf = [] } = resolve(schema);
	return [...Object.keys(properties), ...[...allOf, ...anyOf].flatMap(fieldsOf)];
};
const bodyOf = (operation) =>
	fieldsOf(operation?.requestBody?.content?.['application/json']?.schema);
const check = (label, wanted, found) => {
	for (const field of wanted) if (!found.includes(field)) problems.push(`${label}: ${field}`);
};

for (const { path, required, create, update, filters } of Object.values(contract.resources)) {
	const list = spec.paths[path];
	if (!list) {
		problems.push(`${path} does not exist`);
		continue;
	}
	check(`POST ${path}`, [...required, ...create], bodyOf(list.post));
	check(`PATCH ${path}/{id}`, update, bodyOf(spec.paths[`${path}/{id}`]?.patch));
	check(`GET ${path}`, filters, (list.get.parameters ?? []).map(({ name }) => name));
}
check(`POST ${contract.event.path}`, contract.event.send, bodyOf(spec.paths[contract.event.path]?.post));
for (const path of Object.keys(contract.lookups)) {
	if (!spec.paths[path]) problems.push(`${path} does not exist`);
}

if (problems.length > 0) {
	console.error(`The Loona API no longer matches contract.json:\n- ${problems.join('\n- ')}`);
	process.exit(1);
}
console.log('contract.json matches the Loona API');
