# @wpascal/itflow-mcp

A [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server for self-hosted [ITFlow](https://itflow.org) Instances (`api/v1/`).

Exposes ITFlow's CRM, Support, IT Documentation, Billing, Contracts, and Operations APIs as granular, flat-schema MCP tools with **Module profiles** to keep LLM context focused and a **three-tier write safety model** to prevent unintended customer emails or irreversible deletions.

- **Node.js**: `>= 22.0.0`
- **Transport**: `stdio`
- **Authentication**: `X-API-Key` HTTP header only (never placed in URL query strings)
- **Credential Vault**: Explicitly excluded — encrypted credentials/logins are never exposed
- **Task Approvals**: Can be requested and deleted, but never given — approving is left to people

---

## Self-Hosted ITFlow Setup

1. **Create a dedicated ITFlow Agent & Role (recommended)**
   - In ITFlow, open **Admin > Users > Roles** and configure a Role with only the module permissions your AI assistant needs (for example, Read/Modify on Clients, Support, and Docs, without Delete permissions).
   - Create an ITFlow Agent assigned to that Role.
2. **Generate an API Key**
   - Open **Admin > API Keys** and create a new API Key bound to that Agent (optionally scoped to a single Client).
   - Copy the generated API Key.
3. **Note your Instance URL**
   - Use the base URL of your self-hosted ITFlow Instance, e.g. `https://itflow.example.com` (subpaths such as `https://example.com/itflow` are supported; trailing `/api/v1` is stripped automatically if present).

---

## MCP Client Configuration

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "itflow": {
      "command": "npx",
      "args": ["-y", "@wpascal/itflow-mcp"],
      "env": {
        "ITFLOW_URL": "https://itflow.example.com",
        "ITFLOW_API_KEY": "your-itflow-api-key"
      }
    }
  }
}
```

### Read-Only Exploratory Session

Disable all write tools regardless of the Agent's Role permissions:

```json
{
  "mcpServers": {
    "itflow-readonly": {
      "command": "npx",
      "args": ["-y", "@wpascal/itflow-mcp", "--read-only", "--modules", "all"],
      "env": {
        "ITFLOW_URL": "https://itflow.example.com",
        "ITFLOW_API_KEY": "your-itflow-api-key"
      }
    }
  }
}
```

### Full Billing, Contracts, and Operations Profile

Enable additional Modules and opt in to Tier 2 External Actions only when needed:

```json
{
  "mcpServers": {
    "itflow": {
      "command": "npx",
      "args": [
        "-y",
        "@wpascal/itflow-mcp",
        "--modules",
        "clients,support,docs,billing,contracts,ops",
        "--allow-external-actions"
      ],
      "env": {
        "ITFLOW_URL": "https://itflow.example.com",
        "ITFLOW_API_KEY": "your-itflow-api-key"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add itflow \
  -e ITFLOW_URL=https://itflow.example.com \
  -e ITFLOW_API_KEY=your-itflow-api-key \
  -- npx -y @wpascal/itflow-mcp
```

### Cursor / VS Code (`.cursor/mcp.json` or `.vscode/mcp.json`)

```json
{
  "mcpServers": {
    "itflow": {
      "command": "npx",
      "args": ["-y", "@wpascal/itflow-mcp"],
      "env": {
        "ITFLOW_URL": "https://itflow.example.com",
        "ITFLOW_API_KEY": "your-itflow-api-key",
        "ITFLOW_MODULES": "clients,support,docs"
      }
    }
  }
}
```

---

## Module Profiles

To keep active tool count bounded for LLM tool-calling reliability, `@wpascal/itflow-mcp` groups ITFlow resources into six Modules selectable via `ITFLOW_MODULES` or `--modules` (comma-separated, or `all`).

**Default profile**: `clients,support,docs`

| Module | Resources Covered | Read | Tier 1 Write | Tier 2 External | Tier 3 Delete | Total |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `clients` | Clients, Contacts, Contact Notes, Portal Invites, Locations, Vendors, Vendor Contacts | 13 | 22 | 1 | 6 | 42 |
| `support` | Tickets, Ticket Tasks, Task Approvals, Recurring Tickets, Ticket Replies (Internal Notes / Public Replies), Ticket CCs, Projects | 11 | 25 | 4 | 5 | 45 |
| `docs` | Assets, Asset Notes, Asset Interfaces, Software, Software Keys, Domains, Certificates, Networks, Network IPs, Racks & Rack Units, Services, Documents, Files (+ content), Folders, Knowledge Base Articles | 30 | 55 | 2 | 16 | 103 |
| `billing` | Invoices & Items, Recurring Invoices & Items, Quotes & Items, Payments, Products, Taxes, Expenses, Recurring Expenses, Revenues, Transfers, Accounts | 28 | 40 | 5 | 13 | 86 |
| `contracts` | Contracts (lifecycle, recurring links, signing, hour draws), Prepaid Hours Blocks | 2 | 11 | 1 | 2 | 16 |
| `ops` | Calendars, Calendar Events, Trips, Tags, Categories, Roles, Agents & Agent Time | 15 | 6 | 2 | 3 | 26 |
| **`all`** | All six Modules | **99** | **159** | **15** | **45** | **318** |

> **Excluded by design:** ITFlow's **Credential Vault** (`credentials/`) requires a separate decryption password and is intentionally not exposed. **Giving a Task Approval** (`task_approvals/approve.php`) is not exposed either: ITFlow would record it as the API Key's Agent approving, so an assistant could request an approval and then approve it itself.

---

## Three-Tier Write Safety Model

Because an ITFlow API Key inherits the full permissions of its linked Agent, `@wpascal/itflow-mcp` enforces tool-level safety tiers at startup. Tools in disabled tiers are **not registered** with the MCP client at all.

| Tier | Default | Opt-in Flag / Env Var | MCP Annotations | Scope |
| --- | --- | --- | --- | --- |
| **Read** | Enabled | Always on | `readOnlyHint: true` | `list_*` and `get_*` tools |
| **Tier 1 — Internal Write** | Enabled | Disabled by `--read-only` / `ITFLOW_READ_ONLY=true` | `readOnlyHint: false`, `destructiveHint: false`, `openWorldHint: false` | Internal creates, updates, Archive/Unarchive, Ticket Resolve/Close/Reopen, Internal Notes, `mark_sent`, Contract lifecycle |
| **Tier 2 — External Action** | **Disabled** | `--allow-external-actions` / `ITFLOW_ALLOW_EXTERNAL_ACTIONS=true` | `openWorldHint: true` | Customer-contacting emails, invitations, receipts, and signature requests; making content readable by Clients or the public |
| **Tier 3 — Destructive Delete** | **Disabled** | `--allow-destructive` / `ITFLOW_ALLOW_DESTRUCTIVE=true` | `destructiveHint: true` | Permanent `delete.php` removals |

> `--read-only` takes precedence over both `--allow-external-actions` and `--allow-destructive`.

### Dual-Mode Endpoints Split for Safety

ITFlow endpoints that can optionally send external emails or publish content are split so an LLM cannot trigger an External Action via a parameter slip:

- **Tickets**: `itflow_add_ticket_internal_note` (Tier 1, always `Internal`) vs `itflow_send_ticket_public_reply` (Tier 2, `Public`)
- **Ticket CCs**: `itflow_add_ticket_cc` (Tier 1, `ticket_cc_notify=0`) vs `itflow_add_ticket_cc_and_notify` (Tier 2, `ticket_cc_notify=1`)
- **Task Approvals**: `itflow_request_internal_task_approval` (Tier 1, asks Agents) vs `itflow_request_client_task_approval` (Tier 2, emails Contacts)
- **Knowledge Base Articles**: `itflow_update_kb_article` / `itflow_unarchive_kb_article` (Tier 1, refused when Clients or the public could read the result) vs `itflow_publish_kb_article` / `itflow_unarchive_published_kb_article` (Tier 2)
- **Recurring Tickets**: `itflow_create_recurring_ticket` (Tier 1, schedule only) vs `itflow_raise_recurring_ticket_now` (Tier 2, may email the Client)
- **Invoices & Quotes**: `itflow_mark_invoice_sent` / `itflow_mark_quote_sent` (Tier 1, no email) vs `itflow_send_invoice` / `itflow_send_quote` (Tier 2, emails Contacts)
- **Recurring Invoices**: `itflow_create_recurring_invoice` (Tier 1, `invoice_now=0`) vs `itflow_create_recurring_invoice_and_invoice_now` (Tier 2, `invoice_now=1`)
- **Payments**: `itflow_create_payment` (Tier 1, explicitly sends `email_receipt=0`) vs `itflow_create_payment_and_send_receipt` and `itflow_send_payment_receipt` (Tier 2)
- **Contracts**: Internal CRUD/lifecycle/withdraw (Tier 1) vs `itflow_send_contract_for_signature` (Tier 2)
- **Calendar Events**: `itflow_create_event` / `itflow_update_event` (Tier 1, `send_invites=0`) vs `itflow_send_event_invites` and `itflow_skip_event_occurrence` (Tier 2)

---

## Configuration Reference

CLI flags override environment variables.

| Environment Variable | CLI Flag | Default | Description |
| --- | --- | --- | --- |
| `ITFLOW_URL` | `--url <url>` | _(required)_ | Base URL of your ITFlow Instance (subpaths supported) |
| `ITFLOW_API_KEY` | _(env only)_ | _(required)_ | ITFlow API Key sent via `X-API-Key` header |
| `ITFLOW_MODULES` | `--modules <list>` | `clients,support,docs` | Comma-separated Modules (`clients`, `support`, `docs`, `billing`, `contracts`, `ops`, or `all`) |
| `ITFLOW_READ_ONLY` | `--read-only` / `--no-read-only` | `false` | Disable all write, external, and destructive tools |
| `ITFLOW_ALLOW_EXTERNAL_ACTIONS` | `--allow-external-actions` / `--no-allow-external-actions` | `false` | Enable Tier 2 External Action tools |
| `ITFLOW_ALLOW_DESTRUCTIVE` | `--allow-destructive` / `--no-allow-destructive` | `false` | Enable Tier 3 permanent Delete tools |
| `ITFLOW_TIMEOUT_MS` | `--timeout-ms <ms>` | `30000` | Per-request HTTP timeout in milliseconds |
| `ITFLOW_FILE_READ_EXTENSIONS` | `--file-read-extensions <list>` | `txt,md,markdown,csv,json,pdf` | File types whose content can be read. Replaces the default; `none` turns reading off. See [Reading File Content](docs/user-guide.md#4-reading-file-content) |
| — | `-h`, `--help` | — | Print CLI usage help |
| — | `-v`, `--version` | — | Print package version |

---

## Response Format

All tools return structured JSON (`structuredContent` + formatted text) with a normalized outer envelope while keeping ITFlow's exact `snake_case` record fields inside:

- **List tools**: `{ count, limit, offset, has_more, items }` (ITFlow's `"No resource ..."` empty-read response is normalized to `{ count: 0, ..., items: [] }`)
  - `itflow_list_tickets` lists newest first and can filter by state, assigned Agent, and subject. Filtered lists add `scan_complete`, which is `false` when the search stopped at its limit of 2,000 Tickets. See [Finding Tickets](docs/user-guide.md#finding-tickets)
  - **Breaking in 0.2.0:** `itflow_list_tickets` used to list the oldest Tickets first
  - `itflow_list_tickets` leaves out `ticket_details`, and `itflow_list_documents` leaves out `document_content`, `document_content_raw`, and `document_markdown`. Both name these fields in `omitted_fields`. Use `itflow_get_ticket` or `itflow_get_document` to read the body
  - **Breaking in 0.2.0:** both tools used to return these fields
- **Get tools**: `{ item }` (returns MCP `isError: true` when not found)
- **Create tools**: `{ insert_id, ...extraMetadata }` (preserves fields such as `ticket_reference`, `invoice_reference`, `url`)
- **Update / action / delete tools**: `{ count, ...extraMetadata }` (preserves `message`, `items`, `emailed_to`, etc. when returned by ITFlow)

---

## Documentation

- **[User Guide](docs/user-guide.md)** — Least-privilege ITFlow Role setup, MCP client profiles, example prompts, and troubleshooting
- **[Tools Reference](docs/tools-reference.md)** — Complete catalog of all 318 MCP tools by Module, safety tier, and ITFlow endpoint
- **[Technical Architecture & Contributor Guide](docs/architecture.md)** — System architecture, envelope normalization, programmatic SDK usage, and adding new tools
- **[Agent Eval](docs/agent-eval.md)** — Checking whether an agent picks the right tools, and reading the results
- **[Domain Glossary](GLOSSARY.md)** & **[Architecture Decision Records](docs/adr/)** — Canonical vocabulary and design decisions

---

## Development

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

To run a read-only live smoke test against an ITFlow Instance configured in `.env` (see `.env.example`):

```bash
pnpm smoke:read
```

## License

MIT
