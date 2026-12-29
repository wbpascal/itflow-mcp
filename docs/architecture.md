# Technical Architecture & Contributor Guide

This document describes the internal architecture of `@wpascal/itflow-mcp`, its design invariants, programmatic library usage, and guidelines for extending and testing the server.

---

## 1. Architectural Overview

`@wpascal/itflow-mcp` is a zero-daemon, stateless `stdio` MCP server written in strict TypeScript (ESM, Node `>= 20`). Each running process targets a single self-hosted ITFlow **Instance** and translates MCP tool calls into authenticated HTTP requests against ITFlow's `api/v1/` PHP endpoints.

```mermaid
flowchart LR
    Client["MCP Client\n(Claude Desktop, Cursor, Claude Code)"]
    CLI["src/cli.ts\nStdioServerTransport"]
    Config["src/config.ts\nparseConfig()"]
    Server["src/server.ts\ncreateItflowServer()"]
    Filter["Safety Tier & Module Filter\nisTierEnabled() + MODULE_TOOLS"]
    Tools["src/modules/*\n217 Granular ToolDefinitions"]
    HTTP["src/client.ts\nItflowClient (fetch + X-API-Key)"]
    ITFlow["Self-Hosted ITFlow Instance\n/api/v1/**/*.php"]

    Client <-->|"JSON-RPC over stdio"| CLI
    CLI --> Config
    Config --> Server
    Server --> Filter
    Filter --> Tools
    Tools --> HTTP
    HTTP <-->|"HTTPS GET/POST + X-API-Key"| ITFlow
```

### Architecture Decision Records

Core design choices are documented in `docs/adr/`:

- [ADR-0001: Granular flat tools with configurable module profiles](adr/0001-granular-tools-with-module-profiles.md)
- [ADR-0002: Three-tier write safety model](adr/0002-three-tier-write-safety.md)
- [ADR-0003: Normalized response envelopes with raw ITFlow record fields](adr/0003-normalized-envelope-raw-record-fields.md)

---

## 2. Repository Layout

```text
├── GLOSSARY.md                   # Canonical domain glossary
├── docs/
│   ├── adr/                      # Architecture Decision Records
│   ├── agents/                   # Agent workflow conventions
│   ├── architecture.md           # This document
│   ├── tools-reference.md        # Complete catalog of all 286 tools
│   └── user-guide.md             # End-user setup & troubleshooting guide
├── scripts/
│   └── smoke-read.ts             # Read-only live smoke check against an ITFlow Instance
├── src/
│   ├── cli.ts                    # Executable entrypoint (#!/usr/bin/env node)
│   ├── index.ts                  # Public library barrel exports
│   ├── config.ts                 # Env + CLI flag parsing, URL & module normalization
│   ├── client.ts                 # HTTP client, auth header, envelope normalization, error model
│   ├── tooling.ts                # defineTool(), safety tier predicates, MCP annotations, shared Zod schemas
│   ├── server.ts                 # createItflowServer() factory wiring McpServer + tools
│   └── modules/
│       ├── index.ts              # MODULE_TOOLS registry & getToolsForModules()
│       ├── clients/              # Clients, Contacts, Contact Notes, Locations, Vendors, Vendor Contacts (39 tools)
│       ├── support/              # Tickets, Ticket Tasks, Recurring Tickets, Ticket Replies, Ticket CCs, Projects (42 tools)
│       ├── docs/                 # Assets, Asset Notes, Asset Interfaces, Software, Domains, Certificates, Networks, Network IPs, Racks, Services, Documents (77 tools)
│       ├── billing/              # Invoices, Recurring Invoices, Quotes, Payments, Products, Taxes, Expenses, Recurring Expenses, Revenues, Transfers, Accounts (86 tools)
│       ├── contracts/            # Contracts, Contract Prepaid Hours (16 tools)
│       └── ops/                  # Calendars, Events, Trips, Tags, Categories, Roles, Agents (26 tools)
└── test/
    ├── helpers/mock-fetch.ts     # In-memory fetch mock recording method, URL, headers, and JSON body
    ├── config.test.ts            # CLI/env parsing & validation tests
    ├── client.test.ts            # Envelope normalization, auth header, and error redaction tests
    ├── server.test.ts            # End-to-end MCP InMemoryTransport tests (module & tier gating)
    └── modules/*.test.ts         # Per-module invariant & endpoint routing tests
```

---

## 3. Core Subsystems

### Configuration (`src/config.ts`)

`parseConfig(env, argv)` merges environment variables with CLI overrides (CLI flags always win):

- **URL normalization (`normalizeBaseUrl`)**: validates `http:` / `https:`, strips query/hash, removes trailing slashes, and strips a trailing `/api/v1` so users can paste either `https://itflow.example.com` or `https://itflow.example.com/itflow/api/v1`.
- **Module parsing (`parseModules`)**: splits comma-separated names, deduplicates preserving order, expands `all` to all six `MODULE_NAMES`, and rejects unknown module names with `ConfigError`.
- **Safety policy (`SafetyPolicy`)**: `{ readOnly, allowExternalActions, allowDestructive }`. All three default to `false` (meaning Read + Tier 1 internal writes enabled; Tier 2 and Tier 3 disabled).

### HTTP Client & Envelope Normalization (`src/client.ts`)

`ItflowClient` wraps native `fetch` (injectable via `fetchImpl` for testing) with:

- **Header-only auth**: sends `X-API-Key`, `Accept: application/json`, and `User-Agent`. The API Key is never added to query strings or included in error messages.
- **Timeouts**: every request uses `AbortSignal.timeout(timeoutMs)` (default `30_000` ms).
- **Clean POST payloads**: `stripUndefined()` removes `undefined` keys before `JSON.stringify()` so omitted optional tool arguments are never serialized as `null` or empty strings.
- **Normalized operations**:
  - `list(endpoint, params)` -> `GET` returning `{ count, limit, offset, has_more, items }`. Because ITFlow returns `success: "False"` with `"No resource ..."` for empty result sets, `EMPTY_READ_MESSAGE_RE` normalizes that case into an empty `ListResult`.
  - `get(endpoint, params, label)` -> `GET` returning `{ item }`, throwing `ItflowApiError` with `code: 'not_found'` if empty or `"No resource ..."`.
  - `create(endpoint, body)` -> `POST` extracting numeric `data[0].insert_id` plus any top-level metadata fields (e.g., `invoice_reference`, `ticket_reference`, `url`).
  - `mutate(endpoint, body)` -> `POST` returning `{ count, ...extraFields }`, also preserving non-empty `message` (e.g. `recurring_invoices/status.php`) and array `data` as `items` (e.g. `tags/update.php`).
- **Error taxonomy (`ItflowApiError`)**: classifies failures into `http`, `api`, `not_found`, `network`, or `parse`, converted into `{ isError: true, content: [...] }` by `formatToolError()`.

### Tool Registration & Safety Filtering (`src/tooling.ts`, `src/server.ts`)

Every tool is declared with `defineTool({ name, title, description, module, tier, idempotent?, inputSchema, handler })`:

- `createItflowServer()` iterates `getToolsForModules(config.modules)` and skips any tool where `isTierEnabled(tool.tier, config.safety)` is `false`.
- MCP `ToolAnnotations` are derived automatically from `tier` via `annotationsForTier()`:
  - `read`: `{ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }`
  - `write`: `{ readOnlyHint: false, destructiveHint: false, idempotentHint: idempotent ?? false, openWorldHint: false }`
  - `external`: `{ readOnlyHint: false, destructiveHint: false, idempotentHint: idempotent ?? false, openWorldHint: true }`
  - `destructive`: `{ readOnlyHint: false, destructiveHint: true, idempotentHint: idempotent ?? true, openWorldHint: false }`
- Tool responses return both `structuredContent` (typed JSON object) and a pretty-printed `text` content block for broad MCP client compatibility.

### Dual-Mode Safety Splits

Whenever an ITFlow PHP endpoint conditionally sends external emails or SMS (or defaults to sending them when omitted), we structurally enforce the boundary in code:

| ITFlow Endpoint | Tier 1 (`write`) Tool | Hardcoded Safe Payload | Tier 2 (`external`) Tool |
| --- | --- | --- | --- |
| `ticket_replies/create.php` | `itflow_add_ticket_internal_note` | `ticket_reply_type: 'Internal'` | `itflow_send_ticket_public_reply` (`'Public'`) |
| `ticket_ccs/create.php` | `itflow_add_ticket_cc` | `ticket_cc_notify: 0` | `itflow_add_ticket_cc_and_notify` (`1`) |
| `recurring_invoices/create.php` | `itflow_create_recurring_invoice` | `invoice_now: 0` | `itflow_create_recurring_invoice_and_invoice_now` (`1`) |
| `payments/create.php` | `itflow_create_payment` | `email_receipt: 0` | `itflow_create_payment_and_send_receipt` (`1`) |
| `events/create.php` | `itflow_create_event` | `send_invites: 0` | `itflow_send_event_invites` (`events/send.php`) |
| `events/update.php` | `itflow_update_event` | `send_invites: 0` | `itflow_send_event_invites` (`events/send.php`) |

> Note: `payments/create.php` in ITFlow emails a payment receipt **by default** if `email_receipt` is omitted and SMTP is configured. Explicitly sending `email_receipt: 0` in Tier 1 prevents unintended customer emails.

---

## 4. Programmatic Usage

`@wpascal/itflow-mcp` also exports its TypeScript/ESM building blocks from `src/index.ts` for embedding or custom transports:

```ts
import {
  createItflowServer,
  ItflowClient,
  parseConfig,
} from '@wpascal/itflow-mcp';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const parsed = parseConfig({
  ITFLOW_URL: 'https://itflow.example.com',
  ITFLOW_API_KEY: process.env.ITFLOW_API_KEY,
  ITFLOW_MODULES: 'clients,support',
  ITFLOW_READ_ONLY: 'true',
});

if (parsed.kind === 'config') {
  const client = new ItflowClient({
    baseUrl: parsed.config.baseUrl,
    apiKey: parsed.config.apiKey,
    timeoutMs: parsed.config.timeoutMs,
  });

  const { server, registeredTools } = createItflowServer({
    config: parsed.config,
    client,
  });

  console.error(`Registered ${registeredTools.length} tools`);
  await server.connect(new StdioServerTransport());
}
```

---

## 5. Contributor Guide: Adding a New Tool or Resource

When adding or updating ITFlow API coverage:

1. **Inspect the upstream ITFlow PHP endpoint** (`api/v1/<resource>/*.php` in `itflow-org/itflow`):
   - Confirm HTTP method (`require_get_method.php` vs `require_post_method.php`).
   - Confirm exact parameter names, types, and `isset()` vs `!empty()` semantics (for example, `services/read.php` checks `isset($_GET['review_due'])`, so `false` must omit the parameter).
   - Check whether `client_id` is required unconditionally in SQL (`AND <col>_client_id = $client_id`) vs optional (`if ($client_id != 0 ...)`). Use `writeClientIdSchema` vs `optionalWriteClientIdSchema` accordingly.
   - Audit for any outbound email/SMS/webhook calls (`billingEmailQueue`, `calendarSendInvites`, `contractSignatureSend`, etc.) and split into Tier 1 / Tier 2 tools if dual-mode.
2. **Respect domain boundaries and vocabulary**:
   - Follow canonical terminology from [GLOSSARY.md](../GLOSSARY.md) (use *Instance*, *Agent*, *API Key*, *Client*, *Contact*, *Asset*, *Software*, *Service*, *Archive*, *Delete*).
   - Never expose Credential Vault endpoints (`credentials/`).
3. **Define flat Zod schemas** (`src/modules/<module>/<resource>.ts`):
   - Reuse helpers from `src/tooling.ts`: `paginationSchema`, `optionalClientIdSchema`, `writeClientIdSchema`, `optionalWriteClientIdSchema`, `isoDateSchema`, `requiredIsoDateSchema`, `toItflowFlag`.
   - Keep inner field names in ITFlow's exact `snake_case` (ADR-0003).
   - Follow naming conventions: `itflow_list_*` / `itflow_get_*` (`read`), `itflow_delete_*` (`destructive`), explicit action verbs for Tier 1 (`write`) and Tier 2 (`external`).
4. **Add tests**:
   - Add per-module tests in `test/modules/<module>.test.ts` verifying tool counts, unique names, tier invariants, validation errors, and exact HTTP method/path/query/body shapes via `createMockFetch`.
   - Update `test/server.test.ts` if new safety tiers or modules are introduced.
   - Add new read endpoints to `scripts/smoke-read.ts` and document them in `docs/tools-reference.md`.

---

## 6. Build, Testing, and Release Workflow

### Local Verification

```bash
pnpm install
pnpm typecheck          # Strict TypeScript checking across src/, test/, scripts/
pnpm test               # Vitest unit + MCP InMemoryTransport integration suite
pnpm build              # Clean dist/, compile tsconfig.build.json, chmod +x dist/cli.js
./dist/cli.js --help    # Verify executable CLI binary
pnpm pack --dry-run     # Verify npm tarball includes only dist/, README.md, LICENSE, package.json
```

### Live Read-Only Smoke Test

Create a local `.env` from `.env.example` (ignored by git) and run:

```bash
pnpm smoke:read
```

`smoke-read.ts` forces `ITFLOW_READ_ONLY=true` and runs `limit=2` read checks across every module's `read.php` endpoints.

### Publishing to npm

`package.json` configures `"publishConfig": { "access": "public" }` and a `"prepublishOnly"` hook that runs typecheck, tests, and a clean build automatically:

```bash
npm version patch   # or minor / major
npm publish
```
