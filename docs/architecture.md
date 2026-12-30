# Technical Architecture & Contributor Guide

This document describes the internal architecture of `@wpascal/itflow-mcp`, its design invariants, programmatic library usage, and guidelines for extending and testing the server.

---

## 1. Architectural Overview

`@wpascal/itflow-mcp` is a zero-daemon, stateless `stdio` MCP server written in strict TypeScript (ESM, Node `>= 22`). Each running process targets a single self-hosted ITFlow **Instance** and translates MCP tool calls into authenticated HTTP requests against ITFlow's `api/v1/` PHP endpoints.

```mermaid
flowchart LR
    Client["MCP Client\n(Claude Desktop, Cursor, Claude Code)"]
    CLI["src/cli.ts\nStdioServerTransport"]
    Config["src/config.ts\nparseConfig()"]
    Server["src/server.ts\ncreateItflowServer()"]
    Filter["Safety Tier & Module Filter\nisTierEnabled() + getToolsForModules()"]
    Tools["src/modules/*\n319 Granular ToolDefinitions"]
    HTTP["src/client.ts\nItflowClient (fetch + X-API-Key)"]
    ITFlow["Self-Hosted ITFlow Instance\n/api/v1/**/*.php"]

    Client <-->|"JSON-RPC over stdio"| CLI
    CLI --> Config
    Config --> Server
    Server --> Filter
    Filter --> Tools
    Filter --> Instructions["src/instructions.ts\nbuildInstructions()"]
    Tools --> HTTP
    HTTP <-->|"HTTPS GET/POST + X-API-Key"| ITFlow
```

### Architecture Decision Records

Core design choices are documented in `docs/adr/`:

- [ADR-0001: Granular flat tools with configurable module profiles](adr/0001-granular-tools-with-module-profiles.md)
- [ADR-0002: Three-tier write safety model](adr/0002-three-tier-write-safety.md)
- [ADR-0003: Normalized response envelopes with raw ITFlow record fields](adr/0003-normalized-envelope-raw-record-fields.md)
- [ADR-0004: Filter and order lists inside the MCP server](adr/0004-filter-lists-inside-the-server.md)

---

## 2. Repository Layout

```text
├── GLOSSARY.md                   # Canonical domain glossary
├── docs/
│   ├── adr/                      # Architecture Decision Records
│   ├── agents/                   # Agent workflow conventions
│   ├── agent-eval.md             # How to run the agent eval and read its results
│   ├── architecture.md           # This document
│   ├── tools-reference.md        # Complete catalog of all 319 tools
│   └── user-guide.md             # End-user setup & troubleshooting guide
├── evals/                        # Agent eval for tool selection, run by hand against a mock ITFlow
├── scripts/
│   └── smoke-read.ts             # Read-only live smoke check against an ITFlow Instance
├── src/
│   ├── cli.ts                    # Executable entrypoint (#!/usr/bin/env node)
│   ├── index.ts                  # Public library barrel exports
│   ├── config.ts                 # Env + CLI flag parsing, URL & module normalization
│   ├── client.ts                 # HTTP client, auth header, envelope normalization, error model
│   ├── tooling.ts                # defineTool(), safety tier predicates, MCP annotations, shared Zod schemas, omitFields()
│   ├── scan.ts                   # listNewestFirst(), listOldestFirst(): newest-first order and filters ITFlow does not offer
│   ├── instructions.ts           # buildInstructions(): MCP server instructions for the active config
│   ├── server.ts                 # createItflowServer() factory wiring McpServer + tools
│   └── modules/
│       ├── index.ts              # MODULE_TOOLS registry & getToolsForModules()
│       ├── core-preset.ts        # CORE_PRESET_TOOL_NAMES: the tools selected by `core`
│       ├── clients/              # Clients, Contacts, Contact Notes, Portal Invites, Locations, Vendors, Vendor Contacts (42 tools)
│       ├── support/              # Tickets, Ticket Tasks, Task Approvals, Recurring Tickets, Ticket Replies, Ticket CCs, Projects (46 tools)
│       ├── docs/                 # Assets, Asset Notes, Asset Interfaces, Software, Software Keys, Domains, Certificates, Networks, Network IPs, Racks, Services, Documents, Files, Folders, Knowledge Base Articles (103 tools)
│       ├── billing/              # Invoices, Recurring Invoices, Quotes, Payments, Products, Taxes, Expenses, Recurring Expenses, Revenues, Transfers, Accounts (86 tools)
│       ├── contracts/            # Contracts, Contract Prepaid Hours (16 tools)
│       └── ops/                  # Calendars, Events, Trips, Tags, Categories, Roles, Agents (26 tools)
└── test/
    ├── helpers/mock-fetch.ts     # In-memory fetch mock recording method, URL, headers, and JSON body
    ├── helpers/module-harness.ts # Calls tools through their input schema against the fetch mock
    ├── helpers/list-harness.ts   # A fake ITFlow list endpoint, for list order and filter tests
    ├── helpers/make-pdf.ts       # Builds small PDFs for the file content tests
    ├── config.test.ts            # CLI/env parsing & validation tests
    ├── client.test.ts            # Envelope normalization, auth header, and error redaction tests
    ├── server.test.ts            # End-to-end MCP InMemoryTransport tests (module & tier gating)
    ├── core-preset.test.ts       # Core Preset: size limit, existing tools, tiers, combination with Modules
    ├── instructions.test.ts      # Server instructions per config, including their length limit
    ├── evals/*.test.ts           # Tests of the agent eval's mock, tasks, agent loop, and report (no model)
    └── modules/*.test.ts         # Per-module invariant & endpoint routing tests
```

---

## 3. Core Subsystems

### Configuration (`src/config.ts`)

`parseConfig(env, argv)` merges environment variables with CLI overrides (CLI flags always win):

- **URL normalization (`normalizeBaseUrl`)**: validates `http:` / `https:`, strips query/hash, removes trailing slashes, and strips a trailing `/api/v1` so users can paste either `https://itflow.example.com` or `https://itflow.example.com/itflow/api/v1`.
- **Module parsing (`parseModules`)**: splits comma-separated names, deduplicates preserving order, expands `all` to all six `MODULE_NAMES`, and rejects unknown module names with `ConfigError`. The reserved value `core` is not a Module: it sets `corePreset` and leaves `modules` as they are, so `core` alone gives `{ modules: [], corePreset: true }`. **Breaking in 0.2.0:** `parseModules` used to return only the list of Modules, and `ItflowConfig` now requires `corePreset`.
- **Safety policy (`SafetyPolicy`)**: `{ readOnly, allowExternalActions, allowDestructive }`. All three default to `false` (meaning Read + Tier 1 internal writes enabled; Tier 2 and Tier 3 disabled).
- **Readable file types (`parseFileReadExtensions`)**: a comma-separated list that replaces the default, normalized to lowercase without a leading dot. `none` becomes an empty list, which turns reading off. Handlers get the list as `fileReadExtensions` on `ToolContext`.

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
  - `download(endpoint, query, maxBytes)` -> `GET` returning raw bytes, for `files/download.php`. It stops reading once `maxBytes` is exceeded (`too_large`). Only `application/octet-stream` counts as a file, so a JSON failure or a proxy's login page becomes an `ItflowApiError` and is never returned as content.
- **Error taxonomy (`ItflowApiError`)**: classifies failures into `http`, `api`, `not_found`, `network`, `parse`, or `too_large`, converted into `{ isError: true, content: [...] }` by `formatToolError()`.

### List Order & Filters (`src/scan.ts`)

Some `read.php` endpoints only sort by ID ascending, report no total, and accept no filter beyond the Client ([ADR-0004](adr/0004-filter-lists-inside-the-server.md)). Two functions make up for that:

| Function | Used by |
| --- | --- |
| `listNewestFirst(client, endpoint, { idField, query, matches, limit, offset })` | `itflow_list_tickets`, `itflow_list_invoices`, `itflow_list_quotes` |
| `listOldestFirst(client, endpoint, { query, matches, limit, offset })` | `itflow_list_documents`, `itflow_list_projects` |

**Breaking in 0.2.0:** the Ticket, Invoice and Quote lists used to be oldest first.

`listNewestFirst()` works like this:

- **Finding the end**: it reads the first page of 200. If that is not full, it holds everything and no other request is needed. Otherwise one-record probes at multiples of 200 find the last page, first doubling the page number, then by binary search.
- **Reading backwards**: from the last page towards the first, until `limit` is filled. Records are deduplicated by ID, because a Delete during the scan moves later records to lower offsets.
- **Without `matches`**: `offset` jumps straight to the right place, and there is no cap, so paging reaches every record. Known gap: if older records are deleted between the requests of one such call, that page shifts by as many records.
- **With `matches`**: `limit` and `offset` count matches. At most 2,000 records are read, not counting those read to find the end. `scan_complete` is `false` when that cap stopped the scan before the requested page was full.
- **`has_more`**: `true` whenever unread records remain, even if none of them turns out to match.
- **Errors**: a failed request fails the whole call, so a partial result is never returned as if it were complete.

`listOldestFirst()` keeps ITFlow's order, so it does not have to find the last page. Without `matches` it is a single ordinary list request. With `matches` it reads forwards from the oldest record, with the same cap, `scan_complete`, `has_more` and error handling. If it stops after a full page without a further match, a one-record probe checks whether any records are left. Known gap: if records already read are deleted or archived during the scan, later ones move to lower offsets, and as many can be missed ([ADR-0004](adr/0004-filter-lists-inside-the-server.md)).

`describeScan()` writes the sentences about the cap for the tool descriptions.

### Fields Left Out of Lists (`omitFields()` in `src/tooling.ts`)

ITFlow's list endpoints return every column, so a page of records would carry every full body ([ADR-0003](adr/0003-normalized-envelope-raw-record-fields.md)). `omitFields(result, fields)` removes large fields from the items of a `ListResult` and names them in `omitted_fields`. All other fields keep ITFlow's names and values.

| Tool | Fields left out | Read them with |
| --- | --- | --- |
| `itflow_list_tickets` | `ticket_details` | `itflow_get_ticket` |
| `itflow_list_documents` | `document_content`, `document_content_raw`, `document_markdown` | `itflow_get_document` |

- **Breaking in 0.2.0:** both tools used to return these fields.
- `omitted_fields` is the same on every call, even if the list is empty.
- `ItflowClient.list()` still returns every field, and so do the `get` tools.
- The tool description has to name the `get` tool that returns the body.

### Tool Registration & Safety Filtering (`src/tooling.ts`, `src/server.ts`)

Every tool is declared with `defineTool({ name, title, description, module, tier, idempotent?, isAvailable?, inputSchema, handler })`:

- `createItflowServer()` iterates `getToolsForModules(config.modules, config.corePreset)` and skips any tool where `isTierEnabled(tool.tier, config.safety)` is `false`. A tool can also define `isAvailable(config)` to stay unregistered for another reason, as `itflow_read_file_content` does when reading is turned off.
- MCP `ToolAnnotations` are derived automatically from `tier` via `annotationsForTier()`:
  - `read`: `{ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }`
  - `write`: `{ readOnlyHint: false, destructiveHint: false, idempotentHint: idempotent ?? false, openWorldHint: false }`
  - `external`: `{ readOnlyHint: false, destructiveHint: false, idempotentHint: idempotent ?? false, openWorldHint: true }`
  - `destructive`: `{ readOnlyHint: false, destructiveHint: true, idempotentHint: idempotent ?? true, openWorldHint: false }`
- Tool responses return both `structuredContent` (typed JSON object) and a pretty-printed `text` content block for broad MCP client compatibility.

### Core Preset (`src/modules/core-preset.ts`)

For MCP clients that load every tool up front, `core` selects a small set of tools across Modules ([ADR-0001](adr/0001-granular-tools-with-module-profiles.md)). `getToolsForModules(modules, corePreset)` adds them to the tools of the Modules, each tool once. Safety tiers are applied afterwards, as for any other tool.

- **Size**: at most 40 tools with every tier enabled. `test/core-preset.test.ts` fails if there are more, or if a name in the list has no tool.
- **Changing it**: edit `CORE_PRESET_TOOL_NAMES`, `CORE_PRESET_SUMMARIES` in `src/instructions.ts`, and the table in the README. `buildInstructions()` says that the preset can neither Archive nor Delete, and a test fails if such a tool is added. Descriptions of tools in the preset may only name other tools in it, which is tested too.

### Server Instructions (`src/instructions.ts`)

`buildInstructions(config, registeredTools)` writes the MCP `instructions` sent when a client connects. MCP clients with tool search may load only these and the tool names at first, so they also tell the assistant when to search for our tools and which ones it would search for in vain.

- **Order**: purpose, disabled safety tiers, Modules (enabled, partly available through the Core Preset, and not enabled), terms, workflows. MCP clients may cut the text off, so the most important parts come first.
- **Length**: at most 4,096 characters, [Claude Code's cutoff](https://code.claude.com/docs/en/mcp). `test/instructions.test.ts` checks every combination of Modules, `core`, and safety flags.
- **Tool names**: workflows only name registered tools, checked by the same test.
- **Privacy**: the text never contains the Instance URL or the API Key.

### Dual-Mode Safety Splits

Whenever an ITFlow PHP endpoint conditionally sends external emails or SMS (or defaults to sending them when omitted), we structurally enforce the boundary in code:

| ITFlow Endpoint | Tier 1 (`write`) Tool | Hardcoded Safe Payload | Tier 2 (`external`) Tool |
| --- | --- | --- | --- |
| `ticket_replies/create.php` | `itflow_add_ticket_internal_note` | `ticket_reply_type: 'Internal'` | `itflow_send_ticket_public_reply` (`'Public'`) |
| `ticket_replies/update.php` | `itflow_update_ticket_reply` | Accepts only `ticket_reply_type: 'Internal'`; otherwise reads first and refuses new text unless the reply is an Internal Note | `itflow_update_ticket_public_reply` (reads first; refuses anything but a Public Reply) |
| `ticket_ccs/create.php` | `itflow_add_ticket_cc` | `ticket_cc_notify: 0` | `itflow_add_ticket_cc_and_notify` (`1`) |
| `task_approvals/create.php` | `itflow_request_internal_task_approval` | `approval_scope: 'internal'` | `itflow_request_client_task_approval` (`'client'`) |
| `kb_articles/create.php` | `itflow_create_kb_article` | `kb_article_visibility: 'agents'` | _(none; publish afterwards)_ |
| `kb_articles/update.php` | `itflow_update_kb_article` | Reads first; refuses client-visible results | `itflow_publish_kb_article` (`kb_article_published: 1`) |
| `kb_articles/unarchive.php` | `itflow_unarchive_kb_article` | Reads first; refuses client-visible results | `itflow_unarchive_published_kb_article` |
| `recurring_invoices/create.php` | `itflow_create_recurring_invoice` | `invoice_now: 0` | `itflow_create_recurring_invoice_and_invoice_now` (`1`) |
| `payments/create.php` | `itflow_create_payment` | `email_receipt: 0` | `itflow_create_payment_and_send_receipt` (`1`) |
| `events/create.php` | `itflow_create_event` | `send_invites: 0` | `itflow_send_event_invites` (`events/send.php`) |
| `events/update.php` | `itflow_update_event` | `send_invites: 0` | `itflow_send_event_invites` (`events/send.php`) |

> Note: `payments/create.php` in ITFlow emails a payment receipt **by default** if `email_receipt` is omitted and SMTP is configured. Explicitly sending `email_receipt: 0` in Tier 1 prevents unintended customer emails.

**Read-before-write guard.** Whether a Knowledge Base Article edit is external depends on the article, not on the request. An article is *client-visible* when it is published, not archived, and its visibility is `clients` or `public`. The Tier 1 update and unarchive tools therefore read the article first and send no write if the result would be client-visible, or if the read fails. Known gap: ITFlow has no conditional write, so if someone publishes the article between the two calls, a Tier 1 edit can still go live.

Ticket reply edits work the same way: whether new text is external depends on the reply's current type. Both update tools read it before they change text, unless the same request makes the reply an Internal Note, and neither can make an Internal Note public. The same gap applies if someone changes the type between the two calls.

### File Content (`src/modules/docs/file-content.ts`, `pdf-text.ts`)

- `itflow_read_file_content` reads the File record first and checks `file_ext` (never the name, which can be changed) and `file_size` before downloading. The size limit is enforced again on the bytes received.
- PDFs are converted with `unpdf`, imported on first use. PDF.js runs with `verbosity: 0`, because anything written to stdout would corrupt the MCP protocol.
- `unpdf` 1.9 and later need the global `Iterator`, which is why Node 22 is the minimum version.
- Neither file tool accepts or returns a local path. Otherwise an assistant could send any file the process can read to ITFlow.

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
   - Never expose `task_approvals/approve.php`. ITFlow records the approval as the API Key Agent's own, so an assistant could request and approve in two calls.
3. **Define flat Zod schemas** (`src/modules/<module>/<resource>.ts`):
   - Reuse helpers from `src/tooling.ts`: `paginationSchema`, `optionalClientIdSchema`, `writeClientIdSchema`, `optionalWriteClientIdSchema`, `isoDateSchema`, `requiredIsoDateSchema`, `toItflowFlag`.
   - Keep inner field names in ITFlow's exact `snake_case` (ADR-0003).
   - Follow naming conventions: `itflow_list_*` / `itflow_get_*` (`read`), `itflow_delete_*` (`destructive`), explicit action verbs for Tier 1 (`write`) and Tier 2 (`external`).
   - Update `MODULE_SUMMARIES` in `src/instructions.ts` if a Module gains an important resource or kind of External Action.
4. **Add tests**:
   - Add per-module tests in `test/modules/<module>.test.ts` verifying tool counts, unique names, tier invariants, validation errors, and exact HTTP method/path/query/body shapes via `createMockFetch`.
   - Update `test/server.test.ts` if new safety tiers or modules are introduced.
   - If `test/evals/mock-itflow.test.ts` fails for a new External Action, add its endpoint to `evals/mock-itflow.ts`.
   - Add new read endpoints to `scripts/smoke-read.ts` and document them in `docs/tools-reference.md`.

---

## 6. Build, Testing, and Release Workflow

### Local Verification

```bash
pnpm install
pnpm typecheck          # Strict TypeScript checking across src/, test/, scripts/, evals/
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

### Agent Eval

`pnpm eval` runs a Claude agent through 15 tasks against a mock ITFlow, to see whether changes to the tool surface help. It needs an Anthropic API key and costs money, so it is not part of `pnpm test`. See [Agent Eval](agent-eval.md).

### Publishing to npm

`package.json` configures `"publishConfig": { "access": "public" }` and a `"prepublishOnly"` hook that runs typecheck, tests, and a clean build automatically:

```bash
npm version patch   # or minor / major
npm publish
```
