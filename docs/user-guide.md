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

`@wpascal/itflow-mcp` runs locally over `stdio` via `npx -y @wpascal/itflow-mcp` (requires Node.js `>= 20.0.0`).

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
   - Archiving and unarchiving Clients, Contacts, Locations, Vendors, Assets, Software, Domains, Certificates, Networks, Racks, Services, Documents, Products, and Accounts, as well as Contact and Asset notes.
   - Ticket workflow transitions (`resolve`, `close`, `reopen`), completing and reopening Ticket tasks, and **Internal Notes** (`itflow_add_ticket_internal_note`).
   - Creating Draft Invoices/Quotes, marking Invoices/Quotes sent via another channel (`mark_sent`), recording Payments without emailing receipts (`itflow_create_payment`), recording Revenues, Transfers, and Recurring Expense runs, Contract activation/renewal/cancellation, and silent Calendar Event creation/editing.
3. **Tier 2 — External Actions (opt-in via `--allow-external-actions`):**
   - Operations that email or text Contacts or external guests:
     - `itflow_send_ticket_public_reply`
     - `itflow_add_ticket_cc_and_notify`
     - `itflow_raise_recurring_ticket_now`
     - `itflow_send_invoice`
     - `itflow_create_recurring_invoice_and_invoice_now`
     - `itflow_send_quote`
     - `itflow_create_payment_and_send_receipt`
     - `itflow_send_payment_receipt`
     - `itflow_send_contract_for_signature`
     - `itflow_send_event_invites`
     - `itflow_skip_event_occurrence`
4. **Tier 3 — Permanent Deletes (opt-in via `--allow-destructive`):**
   - All `itflow_delete_*` tools (`delete.php` endpoints). Most ITFlow entities still require the record to be **Archived** first before deletion succeeds. Ticket tasks, vendor contacts, network IPs, asset interfaces, rack units, Recurring Expenses, Revenues, and Transfers have no archive step and are deleted immediately.

> **Priority rule:** `--read-only` (`ITFLOW_READ_ONLY=true`) overrides both `--allow-external-actions` and `--allow-destructive`.

---

## 4. Common Workflows & Example Prompts

### Helpdesk Triage (`clients,support`)

- *"List open Tickets for Client 12 and summarize which ones have no assigned Agent."*
- *"Inspect Ticket 415, look up the Client's Assets and recent Documents, and add an Internal Note summarizing probable root causes."*
- *"Show the task checklist on Ticket 415, mark the backup check done, and add a task to verify the restore (15 minutes)."*
- *"Resolve Ticket 415 and log 00:30:00 of time worked on an Internal Note."*
- *(With `--allow-external-actions`)* *"Send a Public Reply on Ticket 415 letting the Contact know the VPN certificate has been renewed."*

### IT Documentation & CMDB (`clients,docs`)

- *"List all Services for Client 8 where `review_due` is true."*
- *"Find all Certificates and Domains for Client 8 and highlight any expiring within 30 days."*
- *"Document 10.0.20.50 to 10.0.20.80 on Network 6 as Reserved, then plug port 12 of switch Asset 31 into the firewall's LAN interface."*
- *"Show what is mounted in Rack 2 and add a 1U patch panel at U40."*
- *"Create a new Document in folder 3 for Client 8 from this Markdown runbook."*
- *"Renew Software 22 for 1 year with purchase reference PO-2026-44 and assign it to Assets 14 and 15."*

### Billing & Contracts (`clients,billing,contracts`)

- *"Create a Draft Invoice for Client 5 with 2 hours of Consulting at $150 using their default tax rate, then show me the draft total and URL before sending."*
- *"Record a $450 check payment on Invoice 108 (reference CHK-9912) without emailing a receipt."*
- *(With `--allow-external-actions`)* *"Send a payment reminder email with the PDF attached for Invoice 108."*
- *"Record this month's run of the hosting Recurring Expense, and add a $2,000 Transfer from checking to savings dated today."*
- *"Check Contract 14's remaining prepaid hours, add a 10-hour prepaid block bought today, and draw completed Tickets against it."*

### Operations (`ops`)

- *"Show Agent ticket time worked for December 2026 broken down by Client."*
- *"Create an on-site maintenance Calendar Event on Calendar 2 for next Tuesday 09:00–11:00 without sending invites yet."*
- *"Tag Client 5 with `VIP` and `Managed`."*

---

## 5. Troubleshooting

### `Configuration error: Missing ITFLOW_URL` / `Missing ITFLOW_API_KEY`
Ensure both `ITFLOW_URL` and `ITFLOW_API_KEY` are defined in the `env` block of your MCP client config (or pass `--url` on the command line).

### `ITFlow HTTP 401` or `403`
- **Invalid or revoked API Key:** Verify the key under **Admin > API Keys**.
- **Reverse proxy stripping `X-API-Key`:** `@wpascal/itflow-mcp` sends authentication strictly in the `X-API-Key` HTTP header. Ensure Nginx (`underscores_in_headers` is not required for hyphenated headers, just ensure no proxy rules strip custom `X-*` headers) or Apache forwards `X-API-Key` to PHP.
- **Role permissions:** Check the linked Agent's Role in **Admin > Users > Roles**. You can call `itflow_list_roles` (in the `ops` Module) to inspect the exact module permission levels (`0` none, `1` read, `2` modify, `3` full) granted to your API Key.
- **ITFlow module disabled:** Endpoints under Accounts (`bookkeeping`), Calendar/Events (`calendar`), and Trips (`trips`) return HTTP 403 if the corresponding ITFlow module is switched off in **Admin > Settings > Modules**.

### `Delete` Fails with `"No resource"` or Update Error
ITFlow requires many entities (Clients, Contacts, Locations, Vendors, Assets, Software, Domains, Certificates, Networks, Services, Documents, Products) to be **Archived** first (`itflow_archive_*`) before `itflow_delete_*` can permanently remove them.

### Record Not Found vs. Empty List
- `itflow_list_*` tools normalize ITFlow's `"No resource ..."` response into `{ count: 0, limit, offset, has_more: false, items: [] }`.
- `itflow_get_*` tools return an MCP tool error (`isError: true`) when the requested ID does not exist or is outside the API Key's Client scope.

### Timeouts or Self-Signed Certificates
- Increase request timeout with `ITFLOW_TIMEOUT_MS=60000` or `--timeout-ms 60000`.
- For private CA certificates in self-hosted environments, configure Node's `NODE_EXTRA_CA_CERTS=/path/to/ca-bundle.pem` in the MCP server `env` block rather than disabling TLS verification.

---

## Further Reading

- [Tools Reference](tools-reference.md) — Complete catalog of all 224 MCP tools by Module and safety tier
- [Technical Architecture & Contributor Guide](architecture.md) — Codebase design, programmatic SDK usage, and adding new tools
- [Domain Glossary](../GLOSSARY.md) — Canonical project terminology
