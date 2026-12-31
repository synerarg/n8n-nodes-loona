import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class LoonaApi implements ICredentialType {
	name = 'loonaApi';

	displayName = 'Loona API';

	icon: Icon = { light: 'file:../icons/loona.svg', dark: 'file:../icons/loona.dark.svg' };

	documentationUrl = 'https://github.com/synerarg/n8n-nodes-loona#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'lna_live_...',
			description:
				'Create it in Loona under Settings → Developers. Pick only the scopes your workflow needs.',
		},
		{
			// Not shown to users: it only exists to test the node against a staging workspace.
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'hidden',
			default: 'https://loona.com.ar/api/v1',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/me',
		},
		rules: [
			{
				type: 'responseCode',
				properties: {
					value: 401,
					message: 'Loona did not accept this token. Check that it is complete and not revoked.',
				},
			},
		],
	};
}
