import type { IDataObject } from 'n8n-workflow';

export interface FakeRequest {
	method: string;
	url: string;
	qs?: IDataObject;
	body?: IDataObject;
	headers: IDataObject;
}

export interface FakeReply {
	status?: number;
	body: unknown;
	headers?: Record<string, string>;
}

const DATE = 'Fri, 01 Jan 2027 12:00:00 GMT';

/** What n8n gives a node, with the parameters and the API replies chosen by the test. */
export function fakeContext(options: {
	parameters: IDataObject;
	reply: (request: FakeRequest) => FakeReply;
	items?: number;
	mode?: string;
	continueOnFail?: boolean;
	nodeType?: string;
	runIndex?: number;
	staticData?: IDataObject;
	workflowId?: string;
}) {
	const requests: FakeRequest[] = [];
	const context = {
		requests,
		getInputData: () => Array.from({ length: options.items ?? 1 }, () => ({ json: {} })),
		getNode: () => ({
			id: 'node-1',
			name: 'Loona',
			type: options.nodeType ?? '@loona-crm/n8n-nodes-loona.loona',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		getWorkflow: () => ({ id: options.workflowId ?? 'workflow' }),
		getMode: () => options.mode ?? 'trigger',
		getInstanceId: () => 'instance',
		getExecutionId: () => '42',
		getTimezone: () => 'America/Argentina/Buenos_Aires',
		getWorkflowStaticData: () => options.staticData ?? {},
		evaluateExpression: () => options.runIndex ?? 0,
		continueOnFail: () => options.continueOnFail ?? false,
		getCredentials: async () => ({ baseUrl: 'https://loona.test/api/v1' }),
		getNodeParameter(name: string, ...rest: unknown[]) {
			const value = options.parameters[name];
			const extract = rest.some((arg) => (arg as IDataObject)?.extractValue);
			if (extract && value && typeof value === 'object') return (value as IDataObject).value;
			return value === undefined ? rest.find((arg) => typeof arg === 'object') : value;
		},
		helpers: {
			async httpRequestWithAuthentication(_name: string, request: FakeRequest) {
				requests.push(structuredClone(request));
				const { status = 200, body, headers } = options.reply(request);
				return { statusCode: status, body, headers: { date: DATE, ...headers } };
			},
		},
	};
	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a partial fake stands in for several n8n contexts
	return context as any;
}
