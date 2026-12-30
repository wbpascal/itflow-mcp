# User Guide

This guide walks through setting up `@wpascal/itflow-mcp` against a self-hosted ITFlow Instance, selecting the right Agent Role, Module profile, and safety flags for your workflow, and troubleshooting common issues.

---

## 1. Preparing Your ITFlow Instance

### Recommended: Create a Dedicated Agent and Role

Because an ITFlow **API Key** inherits the full permissions of its linked **Agent**, always follow least privilege inside ITFlow in addition to configuring safety flags in `@wpascal/itflow-mcp`.

1. Open **Admin > Users > Roles** in ITFlow and create a Role tailored to how your AI assistant will be used.
2. Open **Admin > Users** and create a dedicated Agent (for example, `AI Assistant` or `MCP Service Account`) assigned to that Role.
3. Open **Admin > API Keys** and create an API Key bound to that Agent.
   - Leave **Client** unrestricted if the Agent should access multiple Clients, or restrict the API Key to a single Client for isolated access.
   - Copy the generated API Key immediately and store it in your MCP client's environment configuration.

### Recommended ITFlow Role Permissions by Profile

| Use Case | `ITFLOW_MODULES` | Recommended ITFlow Role Levels | Recommended Safety Flags |
| --- | --- | --- | --- |
| Read-only lookup & reporting | `all` | Read (`1`) on needed ITFlow areas | `--read-only` |
| Helpdesk / Ticket triage | `clients,support` | Clients: Read (`1`), Support: Modify (`2`) | Default (Internal Notes enabled; Public Replies blocked) |
| Helpdesk + Customer replies | `clients,support` | Clients: Read (`1`), Support: Modify (`2`) | `--allow-external-actions` |
| IT Documentation / CMDB | `clients,docs` | Clients: Modify (`2`), Docs/Assets: Modify (`2`) | Default |
| Everyday work in an MCP client that loads every tool up front | `core` | Clients/Support/Docs: Modify (`2`) | Default |
| Full MSP Operations (default) | `clients,support,docs` | Clients/Support/Docs: Modify (`2`) | Default |
| Billing & Contracts drafting | `clients,billing,contracts` | Clients: Read (`1`), Sales/Financial: Modify (`2`) | Default (Draft Invoices/Quotes; emailing blocked) |
| Full Automation (with emails) | `all` | Modify (`2`) on active areas | `--allow-external-actions` |
| Lifecycle Cleanup / Deletes | _(any)_ | Full (`3`) only where needed | `--allow-destructive` |

> **Client-restricted API Keys:** When an API Key is restricted to specific Clients in ITFlow, always include `client_id` in write calls. ITFlow enforces the Agent's Client scope server-side and rejects cross-Client reads or writes with HTTP 403.

### Instance URL Format

Set `ITFLOW_URL` (or `--url`) to the base URL of your ITFlow Instance:

- Root domain: `https://itflow.example.com`
- Subpath deployment: `https://ops.example.com/itflow`
- Local development: `http://localhost:8080`

Trailing slashes and a trailing `/api/v1` suffix are normalized automatically.

---

## 2. Connecting MCP Clients

`@wpascal/itflow-mcp` runs locally over `stdio` via `npx -y @wpascal/itflow-mcp` (requires Node.js `>= 22.0.0`).

### Claude Desktop

Add an entry to `claude_desktop_config.json`:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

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

### Claude Code

```bash
# Default profile (clients, support, docs; read + internal writes)
claude mcp add itflow \
  -e ITFLOW_URL=https://itflow.example.com \
  -e ITFLOW_API_KEY=your-itflow-api-key \
  -- npx -y @wpascal/itflow-mcp

# Read-only profile across all Modules
claude mcp add itflow-ro \
  -e ITFLOW_URL=https://itflow.example.com \
  -e ITFLOW_API_KEY=your-itflow-api-key \
  -- npx -y @wpascal/itflow-mcp --read-only --modules all
```

### Cursor and VS Code

Create `.cursor/mcp.json` or `.vscode/mcp.json` (do not commit real API Keys to git):

```json
{
  "mcpServers": {
    "itflow": {
      "command": "npx",
      "args": ["-y", "@wpascal/itflow-mcp", "--modules", "clients,support,docs,ops"],
      "env": {
        "ITFLOW_URL": "https://itflow.example.com",
        "ITFLOW_API_KEY": "your-itflow-api-key"
      }
    }
  }
}
```

### MCP Clients That Load Every Tool Up Front

Some MCP clients put the definitions of all tools into every request, and some refuse more than about 100 tools. The default profile is too large for them. Use the Core Preset instead, which has at most 40 tools for looking up Clients, working on Tickets, and documentation:

```json
"env": {
  "ITFLOW_URL": "https://itflow.example.com",
  "ITFLOW_API_KEY": "your-itflow-api-key",
  "ITFLOW_MODULES": "core"
}
```

Add a Module when you need all of it, for example `core,billing` (tools in both are registered once). The README lists [the tools in the preset and which MCP clients need it](../README.md#core-preset).

### Running Multiple Profiles Side-by-Side

Many teams register two MCP server entries against the same ITFlow Instance:

1. `itflow` — default profile (`clients,support,docs`) for everyday triage and documentation without external email risk.
2. `itflow-billing` — `ITFLOW_MODULES=clients,billing,contracts` (optionally with `--read-only` or `--allow-external-actions`) enabled only during billing sessions.

---

## 3. Choosing Modules and Safety Guardrails

### How Safety Tiers Work

Tools in disabled tiers are **omitted from MCP tool registration** so the AI assistant cannot invoke them accidentally:

1. **Read (always enabled):** Listing and fetching records (`itflow_list_*`, `itflow_get_*`).
2. **Tier 1 — Reversible Internal Writes (enabled by default; disabled by `--read-only`):**
   - Creating and updating records internally.
   - Archiving and unarchiving Clients, Contacts, Locations, Vendors, Assets, Software, Domains, Certificates, Networks, Racks, Services, Documents, Files, Products, and Accounts, as well as Contact and Asset notes, and Knowledge Base Articles that Clients cannot read.
   - Ticket workflow transitions (`resolve`, `close`, `reopen`), completing and reopening Ticket tasks, and **Internal Notes** (`itflow_add_ticket_internal_note`).
   - Asking another Agent to approve a Ticket task, writing Knowledge Base Articles for Agents, uploading small text Files, and cancelling Portal Invites.
   - Creating Draft Invoices/Quotes, marking Invoices/Quotes sent via another channel (`mark_sent`), recording Payments without emailing receipts (`itflow_create_payment`), recording Revenues, Transfers, and Recurring Expense runs, Contract activation/renewal/cancellation, and silent Calendar Event creation/editing.
3. **Tier 2 — External Actions (opt-in via `--allow-external-actions`):**
   - Operations that email or text Contacts or external guests, or make content readable by Clients or the public:
     - `itflow_send_ticket_public_reply`
     - `itflow_update_ticket_public_reply`
     - `itflow_add_ticket_cc_and_notify`
     - `itflow_raise_recurring_ticket_now`
     - `itflow_request_client_task_approval`
     - `itflow_invite_contact_to_portal`
     - `itflow_publish_kb_article`
     - `itflow_unarchive_published_kb_article`
     - `itflow_send_invoice`
     - `itflow_create_recurring_invoice_and_invoice_now`
     - `itflow_send_quote`
     - `itflow_create_payment_and_send_receipt`
     - `itflow_send_payment_receipt`
     - `itflow_send_contract_for_signature`
     - `itflow_send_event_invites`
     - `itflow_skip_event_occurrence`
4. **Tier 3 — Permanent Deletes (opt-in via `--allow-destructive`):**
   - All `itflow_delete_*` tools (`delete.php` endpoints). Most ITFlow entities still require the record to be **Archived** first before deletion succeeds. Ticket tasks, vendor contacts, network IPs, asset interfaces, rack units, Task Approvals, Software Keys, Folders, Recurring Expenses, Revenues, and Transfers have no archive step and are deleted immediately. Knowledge Base Articles can be archived but do not have to be.

> **Priority rule:** `--read-only` (`ITFLOW_READ_ONLY=true`) overrides both `--allow-external-actions` and `--allow-destructive`.

> **Portal Invites:** `--allow-external-actions` also lets the assistant invite existing Contacts to the client portal. Once a Contact accepts, they can sign in to their Client's portal, and **primary and technical Contacts see all of that Client's Tickets there**. An invite expires after 7 days and can be cancelled with `itflow_cancel_portal_invite` until it is accepted. If you already use this flag, the invite tool becomes available when you upgrade.

> **Never available:** the Credential Vault, and giving Task Approvals. ITFlow would record an approval as the API Key's Agent approving, so an assistant could request one and then approve it itself. Contacts and Agents approve in ITFlow or from the emailed link.

---

## 4. Reading File Content

The assistant can read the text of Files stored in ITFlow with `itflow_read_file_content` (in the `docs` Module). You decide which file types it may read.

**By default, only these types work:** `txt`, `md`, `markdown`, `csv`, `json`, and `pdf`. Every other type is refused until you allow it.

> **Warning: Files can contain secrets.** Whatever the assistant reads is sent to the AI model. `cfg`, `ovpn`, and `key` files often contain passwords or private keys, so only allow them if that is acceptable to you and your Clients. The types allowed by default are not guaranteed to be safe either: someone may have saved passwords in a `txt` or `csv` File.

### Allowing Another File Type

1. Open the configuration of your MCP client, for example `claude_desktop_config.json` (see [Connecting MCP Clients](#2-connecting-mcp-clients)).
2. In the `env` block of the ITFlow server, add `ITFLOW_FILE_READ_EXTENSIONS`.
3. Set it to the **full** list of types you want, separated by commas.
4. Save the file and restart the MCP client, so that the server restarts too.

> **Important: your list replaces the default list.** It is not added to it. Repeat every default type you want to keep. With `ITFLOW_FILE_READ_EXTENSIONS=cfg`, the assistant can read `cfg` files and nothing else.

A complete entry that keeps the defaults and adds `cfg`:

```json
{
  "mcpServers": {
    "itflow": {
      "command": "npx",
      "args": ["-y", "@wpascal/itflow-mcp"],
      "env": {
        "ITFLOW_URL": "https://itflow.example.com",
        "ITFLOW_API_KEY": "your-itflow-api-key",
        "ITFLOW_FILE_READ_EXTENSIONS": "txt,md,markdown,csv,json,pdf,cfg"
      }
    }
  }
}
```

Other values to copy into the same line:

| Goal | Line in the `env` block |
| --- | --- |
| Defaults plus `cfg` | `"ITFLOW_FILE_READ_EXTENSIONS": "txt,md,markdown,csv,json,pdf,cfg"` |
| Defaults plus `ps1` and `bat` scripts | `"ITFLOW_FILE_READ_EXTENSIONS": "txt,md,markdown,csv,json,pdf,ps1,bat"` |
| Only PDFs | `"ITFLOW_FILE_READ_EXTENSIONS": "pdf"` |
| Turn reading off | `"ITFLOW_FILE_READ_EXTENSIONS": "none"` |

Use `none` on its own; combined with other types it is an error. Upper or lower case, spaces, and a leading dot do not matter. You can also pass the list on the command line with `--file-read-extensions`, which wins over the variable.

### Which Types Can Be Read

| Type | Can it be read? |
| --- | --- |
| `txt`, `md`, `markdown`, `csv`, `json` | Yes, by default |
| `pdf` | Yes, by default (text only, see below) |
| `cfg`, `ovpn`, `key` | If you list them. **Often contain passwords or private keys** |
| `ps1`, `bat` | If you list them |
| `docx`, `xlsx`, `pptx`, `odt` and other Office files | No, even if listed |
| `pfx`, `zip`, `tar`, `gz` | No, even if listed |
| `jpg`, `png`, `gif` and other images, audio, and video | No, even if listed |

Listed types must contain plain text in UTF-8. Anything else is refused as "not readable text". ITFlow remembers a File's type from when it was uploaded, so renaming `router.cfg` to `router.txt` does not make it readable.

### Limits

- **Size:** up to 100 KB, or 10 MB for PDFs. These limits cannot be changed.
- **PDFs:** the assistant gets the text only. Tables and layout may be lost. Scanned PDFs have no text, and password-protected ones cannot be read. If a PDF has more than 100 KB of text, the assistant has to read it a few pages at a time.
- **Uploads are separate:** `itflow_upload_text_file` always accepts `txt`, `md`, `markdown`, `csv`, `json`, and `cfg` up to 100 KB, whatever you set here. Turn uploads off with `--read-only`, which disables all other writes too.
- ITFlow logs every download and updates the File's last-accessed date.

---

## 5. Common Workflows & Example Prompts

### Helpdesk Triage (`clients,support`)

- *"List open Tickets for Client 12 and summarize which ones have no assigned Agent."*
- *"Which open Tickets with VPN in the subject are assigned to Agent 2?"*
- *"Inspect Ticket 415, look up the Client's Assets and recent Documents, and add an Internal Note summarizing probable root causes."*
- *"Show the task checklist on Ticket 415, mark the backup check done, and add a task to verify the restore (15 minutes)."*
- *"Ask Agent 2 to approve the firewall change task on Ticket 415."*
- *"Resolve Ticket 415 and log 00:30:00 of time worked on an Internal Note."*
- *(With `--allow-external-actions`)* *"Send a Public Reply on Ticket 415 letting the Contact know the VPN certificate has been renewed."*
- *(With `--allow-external-actions`)* *"Invite Contact 31 of Client 12 to the client portal."*

#### Finding Tickets

`itflow_list_tickets` lists the newest Tickets first. These filters can be combined with each other and with `client_id`:

| Filter | Finds |
| --- | --- |
| `state` | `open` (neither resolved nor closed), `resolved` (but not closed), or `closed` Tickets |
| `ticket_assigned_to` | Tickets assigned to this Agent ID, or unassigned ones with `0` |
| `ticket_subject` | Tickets whose subject contains this text, ignoring case |

ITFlow cannot apply these filters itself, so the server searches the newest 2,000 Tickets. If that was not enough, the response says `scan_complete: false`: older Tickets were not searched, and a higher `offset` will not reach them. Pass `client_id` to search only one Client's Tickets. Without these filters there is no such limit.

> **Breaking in 0.2.0:** `itflow_list_tickets` used to list the oldest Tickets first. Anything that pages through Tickets with `offset` now gets them in the opposite order.

The list leaves out the Ticket body (`ticket_details`); `itflow_get_ticket` returns it. `itflow_list_documents` does the same with Document bodies, which `itflow_get_document` returns.

> **Breaking in 0.2.0:** both lists used to include the bodies.

#### Finding Invoices, Quotes, Documents, and Projects

These lists have one filter each, which can be combined with `client_id`:

| Tool | Filter | Finds | Order |
| --- | --- | --- | --- |
| `itflow_list_invoices` | `invoice_status` | Invoices that are `Draft`, `Sent`, `Viewed`, `Partial`, `Paid`, `Cancelled`, or `Non-Billable` | Newest first |
| `itflow_list_quotes` | `quote_status` | Quotes that are `Draft`, `Sent`, `Viewed`, `Accepted`, `Declined`, or `Invoiced` | Newest first |
| `itflow_list_documents` | `document_name` | Documents whose name contains this text, ignoring case | Oldest first |
| `itflow_list_projects` | `state` | `open` or `completed` Projects, including archived ones | Oldest first |

"Overdue" is not a status in ITFlow. An Invoice is overdue when its `invoice_due` has passed and its status is `Sent`, `Viewed`, or `Partial`.

As with Tickets, a filtered call searches at most 2,000 records: the newest Invoices and Quotes, but the oldest Documents and Projects. `scan_complete: false` means that the others were not searched, so pass `client_id` to narrow the search.

> **Breaking in 0.2.0:** `itflow_list_invoices` and `itflow_list_quotes` used to list the oldest records first. Anything that pages through them with `offset` now gets them in the opposite order.

### IT Documentation & CMDB (`clients,docs`)

- *"List all Services for Client 8 where `review_due` is true."*
- *"Find all Certificates and Domains for Client 8 and highlight any expiring within 30 days."*
- *"Document 10.0.20.50 to 10.0.20.80 on Network 6 as Reserved, then plug port 12 of switch Asset 31 into the firewall's LAN interface."*
- *"Show what is mounted in Rack 2 and add a 1U patch panel at U40."*
- *"Create a new Document in folder 3 for Client 8 from this Markdown runbook."*
- *"Find the backup report PDF in Client 8's Files and summarize pages 1 to 3."*
- *"Create a Folder called Network for Client 8 and move Files 40 and 41 into it."*
- *"Search the Knowledge Base for VPN setup, and draft a new article from Ticket 415's resolution."*
- *"Add these two keys to Software 22 and hand the first one to Contact 31."*
- *"Renew Software 22 for 1 year with purchase reference PO-2026-44 and assign it to Assets 14 and 15."*

### Billing & Contracts (`clients,billing,contracts`)

- *"Create a Draft Invoice for Client 5 with 2 hours of Consulting at $150 using their default tax rate, then show me the draft total and URL before sending."*
- *"Which Invoices of Client 5 are partially paid, and which Quotes are still waiting for an answer?"*
- *"Record a $450 check payment on Invoice 108 (reference CHK-9912) without emailing a receipt."*
- *(With `--allow-external-actions`)* *"Send a payment reminder email with the PDF attached for Invoice 108."*
- *"Record this month's run of the hosting Recurring Expense, and add a $2,000 Transfer from checking to savings dated today."*
- *"Check Contract 14's remaining prepaid hours, add a 10-hour prepaid block bought today, and draw completed Tickets against it."*

### Operations (`ops`)

- *"Show Agent ticket time worked for December 2026 broken down by Client."*
- *"Create an on-site maintenance Calendar Event on Calendar 2 for next Tuesday 09:00–11:00 without sending invites yet."*
- *"Tag Client 5 with `VIP` and `Managed`."*

---

## 6. Troubleshooting

### `Configuration error: Missing ITFLOW_URL` / `Missing ITFLOW_API_KEY`
Ensure both `ITFLOW_URL` and `ITFLOW_API_KEY` are defined in the `env` block of your MCP client config (or pass `--url` on the command line).

### `ITFlow HTTP 401` or `403`
- **Invalid or revoked API Key:** Verify the key under **Admin > API Keys**.
- **Reverse proxy stripping `X-API-Key`:** `@wpascal/itflow-mcp` sends authentication strictly in the `X-API-Key` HTTP header. Ensure Nginx (`underscores_in_headers` is not required for hyphenated headers, just ensure no proxy rules strip custom `X-*` headers) or Apache forwards `X-API-Key` to PHP.
- **Role permissions:** Check the linked Agent's Role in **Admin > Users > Roles**. You can call `itflow_list_roles` (in the `ops` Module) to inspect the exact module permission levels (`0` none, `1` read, `2` modify, `3` full) granted to your API Key.
- **ITFlow module disabled:** Endpoints under Accounts (`bookkeeping`), Calendar/Events (`calendar`), Trips (`trips`), and the Knowledge Base (`kb`) return HTTP 403 if the corresponding ITFlow module is switched off in **Admin > Settings > Modules**.

### `File ... has type "...", which this server is not allowed to read`
The File's type is not in the list of readable types. The error names the type and the types allowed now. Whoever runs the server can add the type to `ITFLOW_FILE_READ_EXTENSIONS` and restart the MCP client; the assistant cannot. Remember to repeat the types you want to keep, and read the warning about secrets first: see [Reading File Content](#4-reading-file-content).

If `itflow_read_file_content` is missing altogether, reading is turned off (`none`) or the `docs` Module is not enabled.

### `Delete` Fails with `"No resource"` or Update Error
ITFlow requires many entities (Clients, Contacts, Locations, Vendors, Assets, Software, Domains, Certificates, Networks, Services, Documents, Files, Products) to be **Archived** first (`itflow_archive_*`) before `itflow_delete_*` can permanently remove them.

### Record Not Found vs. Empty List
- `itflow_list_*` tools normalize ITFlow's `"No resource ..."` response into `{ count: 0, limit, offset, has_more: false, items: [] }`.
- `itflow_get_*` tools return an MCP tool error (`isError: true`) when the requested ID does not exist or is outside the API Key's Client scope.

### Timeouts or Self-Signed Certificates
- Increase request timeout with `ITFLOW_TIMEOUT_MS=60000` or `--timeout-ms 60000`.
- For private CA certificates in self-hosted environments, configure Node's `NODE_EXTRA_CA_CERTS=/path/to/ca-bundle.pem` in the MCP server `env` block rather than disabling TLS verification.

---

## Further Reading

- [Tools Reference](tools-reference.md) — Complete catalog of all 319 MCP tools by Module and safety tier
- [Technical Architecture & Contributor Guide](architecture.md) — Codebase design, programmatic SDK usage, and adding new tools
- [Domain Glossary](../GLOSSARY.md) — Canonical project terminology
