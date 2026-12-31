# @loona-crm/n8n-nodes-loona

This is an n8n community node. It lets you use [Loona](https://loona.com.ar/en) in your n8n workflows.

Loona is a CRM for small businesses: contacts, clients, a sales pipeline, tasks and the custom objects each team creates.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Trigger](#trigger) · [Usage](#usage) · [Examples](#examples) · [Compatibility](#compatibility) · [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation and install the package `@loona-crm/n8n-nodes-loona`.

## Credentials

You need a Loona account, on any plan, and an API token:

1. In Loona, go to **Settings → Developers** and create a token. Owners and admins can do it.
2. Pick only the scopes your workflow needs, from the table below. A `:write` scope includes its `:read`.
3. In n8n, create a **Loona API** credential and paste the token.

The token works with the access of the person who created it. It never needs the `admin` scope.

| To use | Scope |
| --- | --- |
| Contact | `contacts:write` or `contacts:read` |
| Client | `clients:write` or `clients:read` |
| Deal | `pipeline:write` or `pipeline:read` |
| Task | `tasks:write` or `tasks:read` |
| Custom Object | `modules:write` or `modules:read` |
| Event | `events:write` |
| The custom attributes of contacts, clients and deals | `custom_fields:read` |
| The list of people, to pick an owner or an assignee | `tasks:read` |

## Operations

| Resource | Operations |
| --- | --- |
| Client | Create, Get, Get Many, Update |
| Contact | Create, Create or Update (by email), Get, Get Many, Update |
| Custom Object | Create, Get, Get Many, Update records of an object your workspace created |
| Deal | Create, Get, Get Many, Update |
| Event | Send a custom event, which starts a workflow in Loona |
| Task | Create, Get, Get Many, Update |

The node can also be used as a tool by an n8n AI agent. What the agent can do is limited by the scopes of the token.

## Trigger

**Loona Trigger** checks Loona on the schedule you choose and starts the workflow when a client, contact, deal or task is **created**, or **created or updated**.

- The first time you activate it, it starts from that moment. It does not bring older records.
- If you turn the workflow off and on again, it continues where it stopped.
- A record saved in the last few seconds arrives in the next check.
- Changing only a custom attribute or a relation in Loona does not count as an update.
- Testing it by hand returns the newest record, so you can build the rest of the workflow.

For real-time events, such as a deal won, create a webhook in Loona under **Settings → Developers** and point it to the n8n [Webhook](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/) node.

## Usage

**Custom attributes.** The attributes your workspace added appear by name under **Custom Attributes**. An attribute you leave empty is not sent. Formulas, rollups and the relations of contacts, clients and deals cannot be written through the API, so they are not listed.

**Retries.** With **Retry On Fail**, a create that already reached Loona returns the same record instead of a duplicate. Running the whole workflow again does create another record: to avoid it with contacts, use **Create or Update**. Sending an event has no such protection.

**Clearing a value.** In an update, add the field and leave it empty.

**Rate limits.** Each item is one request. A token can make 60 requests per minute on the Free plan, 120 on Starter, 300 on Pro and 600 on Business. To load many records, use the Loop Over Items and Wait nodes.

**Dates.** A date without a time zone is read in the time zone of the workflow.

## Examples

Import them in n8n with **Import from File** and pick your credential:

- [`examples/form-to-contact.json`](examples/form-to-contact.json): a form creates or updates a contact and opens a deal.
- [`examples/new-client-tasks.json`](examples/new-client-tasks.json): a new client gets an onboarding task.

## Compatibility

Built and tested with n8n 2.50. It has no runtime dependencies.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Loona API documentation](https://loona.com.ar/en/docs)

## Development

```bash
npm install
npm run lint
npm run build
npm test
npm run dev   # n8n with the node on localhost:5678, needs Docker
```

`contract.json` lists what the node sends to the API and reads from it. `node scripts/check-contract.mjs` compares it with the API in production, and the Loona repository keeps a copy with its own test.

The node is programmatic, not declarative, because it translates API errors by code, pages lists in two ways, sends an idempotency key built from the execution and loads the custom attributes at runtime.

## License

[MIT](LICENSE.md)
