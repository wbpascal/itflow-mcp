# Tools Reference

Complete catalog of all **224 MCP tools** exposed by `@wpascal/itflow-mcp`, organized by Module.

- **Default Modules**: `clients,support,docs`
- **Default Safety Policy**: Read + Tier 1 (`write`) enabled; Tier 2 (`external`) requires `--allow-external-actions`; Tier 3 (`destructive`) requires `--allow-destructive`; `--read-only` disables all write tiers.
- **Excluded**: ITFlow Credential Vault (`credentials/`) is never exposed.

## Jump to Module

- [Clients Module (`clients`)](#clients-module-clients) (28 tools)
- [Support Module (`support`)](#support-module-support) (35 tools)
- [IT Documentation Module (`docs`)](#it-documentation-module-docs) (51 tools)
- [Billing Module (`billing`)](#billing-module-billing) (68 tools)
- [Contracts Module (`contracts`)](#contracts-module-contracts) (16 tools)
- [Operations Module (`ops`)](#operations-module-ops) (26 tools)

---

## Clients Module (`clients`)

CRM records: Clients, Contacts, Locations, and Vendors. Included in the default profile.

| Tool | Safety Tier | ITFlow Endpoint | Description |
| --- | --- | --- | --- |
| `itflow_list_clients` | Read | `GET clients/read.php` | List ITFlow Clients visible to the API Key Agent, optionally filtering by exact client_name, with limit/offset pagination. |
| `itflow_get_client` | Read | `GET clients/read.php` | Fetch a single ITFlow Client record by client_id, including its tags. |
| `itflow_create_client` | Tier 1 (`write`) | `POST clients/create.php` | Create a new ITFlow Client. Optionally pass client_rate or client_net_terms to also create a Standard terms contract. |
| `itflow_update_client` | Tier 1 (`write`) | `POST clients/update.php` | Update fields on an existing ITFlow Client. Omitted fields keep their current values. |
| `itflow_archive_client` | Tier 1 (`write`) | `POST clients/archive.php` | Archive an active ITFlow Client (reversible via itflow_unarchive_client). Also pauses active recurring invoices for that Client. |
| `itflow_unarchive_client` | Tier 1 (`write`) | `POST clients/unarchive.php` | Restore an archived ITFlow Client. |
| `itflow_delete_client` | Tier 3 (`destructive`) | `POST clients/delete.php` | Permanently delete an archived ITFlow Client. Irreversible; ITFlow requires the Client to be archived first. |
| `itflow_list_contacts` | Read | `GET contacts/read.php` | List ITFlow Contacts, optionally filtered by client_id, contact_email, or contact_phone_or_mobile. |
| `itflow_get_contact` | Read | `GET contacts/read.php` | Fetch a single ITFlow Contact by contact_id, including its tags and linked Locations. |
| `itflow_create_contact` | Tier 1 (`write`) | `POST contacts/create.php` | Create a new Contact belonging to a Client. Email must be unique within the Client. |
| `itflow_update_contact` | Tier 1 (`write`) | `POST contacts/update.php` | Update an existing Contact. Omitted fields keep their current values. |
| `itflow_archive_contact` | Tier 1 (`write`) | `POST contacts/archive.php` | Archive an active ITFlow Contact (reversible via itflow_unarchive_contact). |
| `itflow_unarchive_contact` | Tier 1 (`write`) | `POST contacts/unarchive.php` | Restore an archived ITFlow Contact. |
| `itflow_delete_contact` | Tier 3 (`destructive`) | `POST contacts/delete.php` | Permanently delete an archived ITFlow Contact. Irreversible; ITFlow requires the Contact to be archived first. |
| `itflow_list_locations` | Read | `GET locations/read.php` | List active (non-archived) ITFlow Locations, optionally filtered by client_id. |
| `itflow_get_location` | Read | `GET locations/read.php` | Fetch a single active ITFlow Location by location_id, including its tags. |
| `itflow_create_location` | Tier 1 (`write`) | `POST locations/create.php` | Create a new Location belonging to a Client. |
| `itflow_update_location` | Tier 1 (`write`) | `POST locations/update.php` | Update an active ITFlow Location. Omitted fields keep their current values. |
| `itflow_archive_location` | Tier 1 (`write`) | `POST locations/archive.php` | Archive an active ITFlow Location (reversible via itflow_unarchive_location). |
| `itflow_unarchive_location` | Tier 1 (`write`) | `POST locations/unarchive.php` | Restore an archived ITFlow Location. |
| `itflow_delete_location` | Tier 3 (`destructive`) | `POST locations/delete.php` | Permanently delete an archived ITFlow Location. Irreversible; ITFlow requires the Location to be archived first. |
| `itflow_list_vendors` | Read | `GET vendors/read.php` | List active (non-archived) ITFlow Vendors, optionally filtered by client_id (use 0 for global/internal Vendors). |
| `itflow_get_vendor` | Read | `GET vendors/read.php` | Fetch a single active ITFlow Vendor by vendor_id, including its tags. |
| `itflow_create_vendor` | Tier 1 (`write`) | `POST vendors/create.php` | Create a new ITFlow Vendor for a Client (or global/internal when client_id is 0 or omitted). |
| `itflow_update_vendor` | Tier 1 (`write`) | `POST vendors/update.php` | Update an active ITFlow Vendor. Omitted fields keep their current values. |
| `itflow_archive_vendor` | Tier 1 (`write`) | `POST vendors/archive.php` | Archive an active ITFlow Vendor (reversible via itflow_unarchive_vendor). |
| `itflow_unarchive_vendor` | Tier 1 (`write`) | `POST vendors/unarchive.php` | Restore an archived ITFlow Vendor. |
| `itflow_delete_vendor` | Tier 3 (`destructive`) | `POST vendors/delete.php` | Permanently delete an archived ITFlow Vendor. Irreversible; ITFlow requires the Vendor to be archived first and rejects deletion if expenses are booked to it. |

---

## Support Module (`support`)

Helpdesk & delivery: Tickets, Recurring Tickets, Ticket Replies (Internal Notes & Public Replies), Ticket CCs, and Projects. Included in the default profile.

| Tool | Safety Tier | ITFlow Endpoint | Description |
| --- | --- | --- | --- |
| `itflow_list_tickets` | Read | `GET tickets/read.php` | List ITFlow Tickets visible to the API Key Agent, optionally filtered by client_id, with limit/offset pagination. |
| `itflow_get_ticket` | Read | `GET tickets/read.php` | Fetch a single ITFlow Ticket by ticket_id, including its status details, tags, CCs, and linked people. |
| `itflow_create_ticket` | Tier 1 (`write`) | `POST tickets/create.php` | Create a new ITFlow Ticket (for a Client or internal work when client_id is 0/omitted). Does not email the Client Contact; use ticket_notify="agents" to notify internal Agents only. |
| `itflow_update_ticket` | Tier 1 (`write`) | `POST tickets/update.php` | Update fields on an open ITFlow Ticket (closed Tickets cannot be updated). Omitted fields keep their current values. |
| `itflow_resolve_ticket` | Tier 1 (`write`) | `POST tickets/resolve.php` | Mark an open ITFlow Ticket as Resolved (status 4), recording resolution SLA time. Can be reversed via itflow_reopen_ticket. |
| `itflow_close_ticket` | Tier 1 (`write`) | `POST tickets/close.php` | Close an ITFlow Ticket (status 5). Note: in ITFlow, closed Tickets are final and cannot be reopened or edited. |
| `itflow_reopen_ticket` | Tier 1 (`write`) | `POST tickets/reopen.php` | Reopen a Resolved ITFlow Ticket back to Open (closed Tickets cannot be reopened). |
| `itflow_delete_ticket` | Tier 3 (`destructive`) | `POST tickets/delete.php` | Permanently delete an open/resolved ITFlow Ticket along with its replies, tasks, attachments, and history. Closed Tickets cannot be deleted. |
| `itflow_list_recurring_tickets` | Read | `GET recurring_tickets/read.php` | List ITFlow Recurring Tickets (including paused ones, which have recurring_ticket_paused_at set), optionally filtered by client_id. |
| `itflow_get_recurring_ticket` | Read | `GET recurring_tickets/read.php` | Fetch a single ITFlow Recurring Ticket by recurring_ticket_id, including its tasks, additional Assets, and template fill-ins. |
| `itflow_create_recurring_ticket` | Tier 1 (`write`) | `POST recurring_tickets/create.php` | Schedule an ITFlow Ticket to be raised repeatedly for a Client. Raises nothing immediately; scheduled runs may later email the Client when ITFlow Client notifications are on. |
| `itflow_update_recurring_ticket` | Tier 1 (`write`) | `POST recurring_tickets/update.php` | Update fields on an ITFlow Recurring Ticket. Omitted fields keep their current values; moving next_date re-anchors the schedule to that day. |
| `itflow_set_recurring_ticket_status` | Tier 1 (`write`) | `POST recurring_tickets/status.php` | Pause or resume (activate) an ITFlow Recurring Ticket. Runs missed while paused are not raised on resume. |
| `itflow_raise_recurring_ticket_now` | Tier 2 (`external`) | `POST recurring_tickets/raise.php` | External Action: Raise the next Ticket of an ITFlow Recurring Ticket immediately, emailing the Client when ITFlow Client notifications are on. Replaces the next scheduled run, which moves on. |
| `itflow_delete_recurring_ticket` | Tier 3 (`destructive`) | `POST recurring_tickets/delete.php` | Permanently delete an ITFlow Recurring Ticket along with its tasks and additional Asset links. Tickets it already raised are kept. |
| `itflow_list_ticket_replies` | Read | `GET ticket_replies/read.php` | List replies and Internal Notes across Tickets or for a specific ticket_id, optionally filtering by type (Internal, Public, or Client). |
| `itflow_get_ticket_reply` | Read | `GET ticket_replies/read.php` | Fetch a single Ticket reply or Internal Note by ticket_reply_id. |
| `itflow_add_ticket_internal_note` | Tier 1 (`write`) | `POST ticket_replies/create.php` | Add a staff-only Internal Note to an open ITFlow Ticket. Never emails the Contact or CCs. |
| `itflow_send_ticket_public_reply` | Tier 2 (`external`) | `POST ticket_replies/create.php` | External Action: Post a Public Reply to an open ITFlow Ticket, emailing the Contact and CCs and counting toward first-response SLA. |
| `itflow_update_ticket_reply` | Tier 1 (`write`) | `POST ticket_replies/update.php` | Edit an Agent Internal Note or Public Reply (Client-authored replies cannot be edited). Changing ticket_reply_type does not send email. |
| `itflow_archive_ticket_reply` | Tier 1 (`write`) | `POST ticket_replies/archive.php` | Archive a Ticket reply or Internal Note so it is hidden from the Ticket thread. |
| `itflow_list_ticket_ccs` | Read | `GET ticket_ccs/read.php` | List all CC email addresses attached to a specific ITFlow Ticket. |
| `itflow_add_ticket_cc` | Tier 1 (`write`) | `POST ticket_ccs/create.php` | Add one or more CC email addresses to an open ITFlow Ticket without immediately emailing them. |
| `itflow_add_ticket_cc_and_notify` | Tier 2 (`external`) | `POST ticket_ccs/create.php` | External Action: Add one or more Client CC email addresses to an open ITFlow Ticket and immediately email each new CC a link to the Ticket. |
| `itflow_remove_ticket_cc` | Tier 1 (`write`) | `POST ticket_ccs/delete.php` | Remove a CC from an open ITFlow Ticket by ticket_cc_id, or by ticket_id + ticket_cc_email. |
| `itflow_list_projects` | Read | `GET projects/read.php` | List ITFlow Projects (open, completed, and archived), optionally filtered by client_id (use 0 for internal Projects). |
| `itflow_get_project` | Read | `GET projects/read.php` | Fetch a single ITFlow Project by project_id, including its linked Tickets, progress stats, and phases. |
| `itflow_create_project` | Tier 1 (`write`) | `POST projects/create.php` | Create a new ITFlow Project (for a Client or internal work when client_id is 0/omitted), optionally raising Tickets from a Project template. |
| `itflow_update_project` | Tier 1 (`write`) | `POST projects/update.php` | Update fields on a non-archived ITFlow Project. Provide at least one field to change. |
| `itflow_apply_project_template` | Tier 1 (`write`) | `POST projects/apply_template.php` | Raise a Project template’s Tickets onto an open ITFlow Project (does not email the Client). |
| `itflow_complete_project` | Tier 1 (`write`) | `POST projects/complete.php` | Mark an ITFlow Project complete (ITFlow requires all of its Tickets to be closed/resolved first). |
| `itflow_reopen_project` | Tier 1 (`write`) | `POST projects/reopen.php` | Reopen a completed ITFlow Project. |
| `itflow_archive_project` | Tier 1 (`write`) | `POST projects/archive.php` | Archive an ITFlow Project (reversible via itflow_unarchive_project). |
| `itflow_unarchive_project` | Tier 1 (`write`) | `POST projects/unarchive.php` | Restore an archived ITFlow Project. |
| `itflow_delete_project` | Tier 3 (`destructive`) | `POST projects/delete.php` | Permanently delete an archived ITFlow Project (its Tickets remain unlinked). ITFlow requires the Project to be archived first. |

---

## IT Documentation Module (`docs`)

CMDB & documentation: Assets, Software, Domains, Certificates, Networks, Services, and Documents. Included in the default profile. Credential Vault is excluded.

| Tool | Safety Tier | ITFlow Endpoint | Description |
| --- | --- | --- | --- |
| `itflow_list_assets` | Read | `GET assets/read.php` | List ITFlow Assets visible to the API Key Agent, optionally filtering by client_id or one lookup field (asset_type, asset_name, asset_serial, asset_mac, asset_uri, or asset_uri_2). Includes tags, specs, RMM info, and assigned Contacts. |
| `itflow_get_asset` | Read | `GET assets/read.php` | Fetch a single ITFlow Asset by asset_id, including its tags, specs, RMM links, and assigned Contact IDs. |
| `itflow_create_asset` | Tier 1 (`write`) | `POST assets/create.php` | Create a new ITFlow Asset belonging to a Client, along with its primary network interface, Contact assignments, and optional type-specific specs. |
| `itflow_update_asset` | Tier 1 (`write`) | `POST assets/update.php` | Update fields on an existing ITFlow Asset and its primary network interface. Omitted fields keep their current values. |
| `itflow_archive_asset` | Tier 1 (`write`) | `POST assets/archive.php` | Archive an active ITFlow Asset (reversible via itflow_unarchive_asset). |
| `itflow_unarchive_asset` | Tier 1 (`write`) | `POST assets/unarchive.php` | Restore an archived ITFlow Asset. |
| `itflow_delete_asset` | Tier 3 (`destructive`) | `POST assets/delete.php` | Permanently delete an ITFlow Asset along with its interfaces, rack placements, and RMM link. Irreversible. |
| `itflow_list_software` | Read | `GET software/read.php` | List active (non-archived) ITFlow Software records, optionally filtering by client_id, software_key, software_name, or software_type. |
| `itflow_get_software` | Read | `GET software/read.php` | Fetch a single active ITFlow Software record by software_id, including its tags. |
| `itflow_create_software` | Tier 1 (`write`) | `POST software/create.php` | Create a new ITFlow Software record belonging to a Client. Optionally pass software_keys to attach additional per-seat keys. |
| `itflow_update_software` | Tier 1 (`write`) | `POST software/update.php` | Update fields on an active ITFlow Software record. Omitted fields keep their current values. |
| `itflow_renew_software` | Tier 1 (`write`) | `POST software/renew.php` | Renew an ITFlow Software record by extending its expiration date by a term (1m, 3m, 6m, 1y, 2y, 3y) or setting an explicit renew_date, optionally recording a purchase_reference. Returns the new software_expire date. |
| `itflow_set_software_seats` | Tier 1 (`write`) | `POST software/seats.php` | Assign seat holders on an ITFlow Software record by replacing its Asset and/or Contact seat lists. Omitting asset_ids or contact_ids leaves that list unchanged; returns added, removed, and any seat-count warning. |
| `itflow_archive_software` | Tier 1 (`write`) | `POST software/archive.php` | Archive an active ITFlow Software record (reversible via itflow_unarchive_software). |
| `itflow_unarchive_software` | Tier 1 (`write`) | `POST software/unarchive.php` | Restore an archived ITFlow Software record. |
| `itflow_delete_software` | Tier 3 (`destructive`) | `POST software/delete.php` | Permanently delete an archived ITFlow Software record along with its seats, keys, and links. Irreversible; ITFlow requires the Software to be archived first. |
| `itflow_list_domains` | Read | `GET domains/read.php` | List active (non-archived) ITFlow Domains, optionally filtering by client_id or exact domain_name. |
| `itflow_get_domain` | Read | `GET domains/read.php` | Fetch a single active ITFlow Domain by domain_id, including its tags. |
| `itflow_create_domain` | Tier 1 (`write`) | `POST domains/create.php` | Create a new ITFlow Domain belonging to a Client (must be unique per Client; ITFlow normalizes the name and populates DNS/WHOIS metadata). |
| `itflow_update_domain` | Tier 1 (`write`) | `POST domains/update.php` | Update fields on an active ITFlow Domain. Omitted fields keep their current values. |
| `itflow_archive_domain` | Tier 1 (`write`) | `POST domains/archive.php` | Archive an active ITFlow Domain (reversible via itflow_unarchive_domain). |
| `itflow_unarchive_domain` | Tier 1 (`write`) | `POST domains/unarchive.php` | Restore an archived ITFlow Domain. |
| `itflow_delete_domain` | Tier 3 (`destructive`) | `POST domains/delete.php` | Permanently delete an archived ITFlow Domain (unlinks it from Services; Certificates remain). Irreversible; ITFlow requires the Domain to be archived first. |
| `itflow_list_certificates` | Read | `GET certificates/read.php` | List ITFlow Certificates visible to the API Key Agent, optionally filtering by client_id or exact certificate_name. Includes covered certificate_domain_ids. |
| `itflow_get_certificate` | Read | `GET certificates/read.php` | Fetch a single ITFlow Certificate by certificate_id, including its covered certificate_domain_ids. |
| `itflow_create_certificate` | Tier 1 (`write`) | `POST certificates/create.php` | Create a new ITFlow Certificate belonging to a Client. Provide at least certificate_name, certificate_domain, or a PEM in certificate_public_key. |
| `itflow_update_certificate` | Tier 1 (`write`) | `POST certificates/update.php` | Update fields on an active ITFlow Certificate. Omitted fields keep their current values. |
| `itflow_archive_certificate` | Tier 1 (`write`) | `POST certificates/archive.php` | Archive an active ITFlow Certificate (reversible via itflow_unarchive_certificate). |
| `itflow_unarchive_certificate` | Tier 1 (`write`) | `POST certificates/unarchive.php` | Restore an archived ITFlow Certificate. |
| `itflow_delete_certificate` | Tier 3 (`destructive`) | `POST certificates/delete.php` | Permanently delete an archived ITFlow Certificate along with its history and Service links. Irreversible; ITFlow requires the Certificate to be archived first. |
| `itflow_list_networks` | Read | `GET networks/read.php` | List active (non-archived) ITFlow Networks, optionally filtering by client_id or exact network_name. |
| `itflow_get_network` | Read | `GET networks/read.php` | Fetch a single active ITFlow Network by network_id, including its tags. |
| `itflow_create_network` | Tier 1 (`write`) | `POST networks/create.php` | Create a new ITFlow Network belonging to a Client. |
| `itflow_update_network` | Tier 1 (`write`) | `POST networks/update.php` | Update fields on an active ITFlow Network. Omitted fields keep their current values. |
| `itflow_archive_network` | Tier 1 (`write`) | `POST networks/archive.php` | Archive an active ITFlow Network (reversible via itflow_unarchive_network). |
| `itflow_unarchive_network` | Tier 1 (`write`) | `POST networks/unarchive.php` | Restore an archived ITFlow Network. |
| `itflow_delete_network` | Tier 3 (`destructive`) | `POST networks/delete.php` | Permanently delete an archived ITFlow Network (Asset interfaces remain unlinked). Irreversible; ITFlow requires the Network to be archived first. |
| `itflow_list_services` | Read | `GET services/read.php` | List ITFlow Services visible to the API Key Agent, optionally filtering by client_id, exact service_name, review_due (due within 30 days or overdue), or including archived Services. |
| `itflow_get_service` | Read | `GET services/read.php` | Fetch a single ITFlow Service by service_id, including its tags. |
| `itflow_create_service` | Tier 1 (`write`) | `POST services/create.php` | Create a new ITFlow Service belonging to a Client. |
| `itflow_update_service` | Tier 1 (`write`) | `POST services/update.php` | Update fields on an active ITFlow Service. Omitted fields keep their current values (changing service_review_interval without service_review_due recalculates the next review date). |
| `itflow_archive_service` | Tier 1 (`write`) | `POST services/archive.php` | Archive an active ITFlow Service (reversible via itflow_unarchive_service). |
| `itflow_unarchive_service` | Tier 1 (`write`) | `POST services/unarchive.php` | Restore an archived ITFlow Service. |
| `itflow_delete_service` | Tier 3 (`destructive`) | `POST services/delete.php` | Permanently delete an archived ITFlow Service along with its links and tags. Irreversible; ITFlow requires the Service to be archived first. |
| `itflow_list_documents` | Read | `GET documents/read.php` | List active (non-archived) ITFlow Documents visible to the API Key Agent, optionally filtering by client_id, with limit/offset pagination. |
| `itflow_get_document` | Read | `GET documents/read.php` | Fetch a single active ITFlow Document by document_id, including its tags. |
| `itflow_create_document` | Tier 1 (`write`) | `POST documents/create.php` | Create a new ITFlow Document belonging to a Client. Provide document_name and either document_markdown or document_content. |
| `itflow_update_document` | Tier 1 (`write`) | `POST documents/update.php` | Update an ITFlow Document while preserving the prior version in ITFlow document_versions history. Omitted fields keep their current values. |
| `itflow_archive_document` | Tier 1 (`write`) | `POST documents/archive.php` | Archive an active ITFlow Document (reversible via itflow_unarchive_document). |
| `itflow_unarchive_document` | Tier 1 (`write`) | `POST documents/unarchive.php` | Restore an archived ITFlow Document. |
| `itflow_delete_document` | Tier 3 (`destructive`) | `POST documents/delete.php` | Permanently delete an archived ITFlow Document along with its versions, links, and uploaded files. Irreversible; ITFlow requires the Document to be archived first. |

---

## Billing Module (`billing`)

Sales & accounting: Invoices (+ items), Recurring Invoices (+ items), Quotes (+ items), Payments, Products, Taxes, Expenses, and Accounts.

| Tool | Safety Tier | ITFlow Endpoint | Description |
| --- | --- | --- | --- |
| `itflow_list_invoices` | Read | `GET invoices/read.php` | List ITFlow Invoices visible to the API Key Agent (including tax breakdown fields), optionally filtered by client_id, with limit/offset pagination. |
| `itflow_get_invoice` | Read | `GET invoices/read.php` | Fetch a single ITFlow Invoice by invoice_id, including tax breakdown fields. |
| `itflow_create_invoice` | Tier 1 (`write`) | `POST invoices/create.php` | Create a new Draft ITFlow Invoice for a Client with optional line items. Never emails the Client; use itflow_mark_invoice_sent or itflow_send_invoice afterward. |
| `itflow_update_invoice` | Tier 1 (`write`) | `POST invoices/update.php` | Update header fields on an ITFlow Invoice (date, due, scope, category_id, discount, discount_percent, note). Omitted fields keep their current values. |
| `itflow_mark_invoice_sent` | Tier 1 (`write`) | `POST invoices/mark_sent.php` | Mark an ITFlow Invoice as Sent without emailing the Client (e.g., delivered via another channel). |
| `itflow_send_invoice` | Tier 2 (`external`) | `POST invoices/send.php` | External Action: Email an ITFlow Invoice (or a payment reminder) to the Client Contacts with a payment link and optional PDF attachment (also sends SMS if configured). |
| `itflow_cancel_invoice` | Tier 1 (`write`) | `POST invoices/cancel.php` | Cancel an ITFlow Invoice (marks status Cancelled and returns tracked Product stock). |
| `itflow_delete_invoice` | Tier 3 (`destructive`) | `POST invoices/delete.php` | Permanently delete an ITFlow Invoice along with its line items, history, and payments (blocked if any payment cleared on a reconciled statement). Irreversible. |
| `itflow_list_invoice_items` | Read | `GET invoice_items/read.php` | List line items belonging to a specific ITFlow Invoice. |
| `itflow_get_invoice_item` | Read | `GET invoice_items/read.php` | Fetch a single Invoice line item by item_id. |
| `itflow_create_invoice_item` | Tier 1 (`write`) | `POST invoice_items/create.php` | Add a line item to an editable (unpaid) ITFlow Invoice and recalculate Invoice totals. |
| `itflow_update_invoice_item` | Tier 1 (`write`) | `POST invoice_items/update.php` | Update an existing line item on an editable ITFlow Invoice and recalculate totals. |
| `itflow_delete_invoice_item` | Tier 3 (`destructive`) | `POST invoice_items/delete.php` | Permanently delete a line item from an editable ITFlow Invoice, returning tracked Product stock and recalculating totals. |
| `itflow_list_recurring_invoices` | Read | `GET recurring_invoices/read.php` | List ITFlow Recurring Invoices visible to the API Key Agent, optionally filtered by client_id. |
| `itflow_get_recurring_invoice` | Read | `GET recurring_invoices/read.php` | Fetch a single ITFlow Recurring Invoice by recurring_invoice_id, including its line items. |
| `itflow_create_recurring_invoice` | Tier 1 (`write`) | `POST recurring_invoices/create.php` | Create a new ITFlow Recurring Invoice schedule with its line items without immediately invoicing or emailing the Client. |
| `itflow_create_recurring_invoice_and_invoice_now` | Tier 2 (`external`) | `POST recurring_invoices/create.php` | External Action: Create a Recurring Invoice and immediately generate and send its first Invoice to the Client Contacts. |
| `itflow_update_recurring_invoice` | Tier 1 (`write`) | `POST recurring_invoices/update.php` | Update fields on an ITFlow Recurring Invoice (frequency, next_date, scope, note, category_id, discount, discount_percent). |
| `itflow_set_recurring_invoice_status` | Tier 1 (`write`) | `POST recurring_invoices/status.php` | Pause or resume (activate) an ITFlow Recurring Invoice. |
| `itflow_delete_recurring_invoice` | Tier 3 (`destructive`) | `POST recurring_invoices/delete.php` | Permanently delete an ITFlow Recurring Invoice along with its line items, history, and autopay configuration. Previously generated Invoices remain. |
| `itflow_list_recurring_invoice_items` | Read | `GET recurring_invoice_items/read.php` | List line items belonging to a specific ITFlow Recurring Invoice. |
| `itflow_get_recurring_invoice_item` | Read | `GET recurring_invoice_items/read.php` | Fetch a single Recurring Invoice line item by item_id. |
| `itflow_create_recurring_invoice_item` | Tier 1 (`write`) | `POST recurring_invoice_items/create.php` | Add a line item to an ITFlow Recurring Invoice and recalculate its total. |
| `itflow_update_recurring_invoice_item` | Tier 1 (`write`) | `POST recurring_invoice_items/update.php` | Update an existing line item on an ITFlow Recurring Invoice. |
| `itflow_delete_recurring_invoice_item` | Tier 3 (`destructive`) | `POST recurring_invoice_items/delete.php` | Permanently delete a line item from an ITFlow Recurring Invoice. |
| `itflow_list_quotes` | Read | `GET quotes/read.php` | List ITFlow Quotes visible to the API Key Agent (including tax breakdown fields), optionally filtered by client_id. |
| `itflow_get_quote` | Read | `GET quotes/read.php` | Fetch a single ITFlow Quote by quote_id, including tax breakdown fields. |
| `itflow_create_quote` | Tier 1 (`write`) | `POST quotes/create.php` | Create a new Draft ITFlow Quote for a Client with optional one-time and recurring line items. Never emails the Client. |
| `itflow_update_quote` | Tier 1 (`write`) | `POST quotes/update.php` | Update header fields on an ITFlow Quote (date, expire, scope, category_id, discount, discount_percent, note). |
| `itflow_mark_quote_sent` | Tier 1 (`write`) | `POST quotes/mark_sent.php` | Mark an ITFlow Quote as Sent without emailing the Client. |
| `itflow_send_quote` | Tier 2 (`external`) | `POST quotes/send.php` | External Action: Email an ITFlow Quote to Client Contacts with a review/acceptance link and optional PDF attachment. |
| `itflow_accept_quote` | Tier 1 (`write`) | `POST quotes/accept.php` | Record that a Client accepted an ITFlow Quote (marks status Accepted). |
| `itflow_decline_quote` | Tier 1 (`write`) | `POST quotes/decline.php` | Record that a Client declined an ITFlow Quote (marks status Declined). |
| `itflow_convert_quote_to_invoice` | Tier 1 (`write`) | `POST quotes/invoice.php` | Convert an Accepted ITFlow Quote into a Draft Invoice (for one-time lines) and/or Recurring Invoice(s) (for recurring lines). Marks the Quote Invoiced without emailing the Client. |
| `itflow_delete_quote` | Tier 3 (`destructive`) | `POST quotes/delete.php` | Permanently delete an ITFlow Quote along with its line items and history. Irreversible. |
| `itflow_list_quote_items` | Read | `GET quote_items/read.php` | List line items belonging to a specific ITFlow Quote. |
| `itflow_get_quote_item` | Read | `GET quote_items/read.php` | Fetch a single Quote line item by item_id. |
| `itflow_create_quote_item` | Tier 1 (`write`) | `POST quote_items/create.php` | Add a line item to an editable ITFlow Quote and recalculate totals. |
| `itflow_update_quote_item` | Tier 1 (`write`) | `POST quote_items/update.php` | Update an existing line item on an editable ITFlow Quote. |
| `itflow_delete_quote_item` | Tier 3 (`destructive`) | `POST quote_items/delete.php` | Permanently delete a line item from an editable ITFlow Quote. |
| `itflow_list_payments` | Read | `GET payments/read.php` | List ITFlow Invoice Payments visible to the API Key Agent, optionally filtered by invoice_id or client_id. |
| `itflow_get_payment` | Read | `GET payments/read.php` | Fetch a single ITFlow Payment by payment_id. |
| `itflow_create_payment` | Tier 1 (`write`) | `POST payments/create.php` | Record a Payment against a sent ITFlow Invoice without emailing a receipt to the Client (explicitly sets email_receipt=0). |
| `itflow_create_payment_and_send_receipt` | Tier 2 (`external`) | `POST payments/create.php` | External Action: Record a Payment against a sent ITFlow Invoice and email the payment receipt to the Client primary and billing Contacts. |
| `itflow_update_payment` | Tier 1 (`write`) | `POST payments/update.php` | Update fields on an ITFlow Payment (date, amount, account_id, payment_method, reference) and recalculate the Invoice status. |
| `itflow_send_payment_receipt` | Tier 2 (`external`) | `POST payments/send.php` | External Action: Email a payment receipt for an existing Payment to the Client primary and billing Contacts. |
| `itflow_delete_payment` | Tier 3 (`destructive`) | `POST payments/delete.php` | Permanently delete an ITFlow Payment (blocked if cleared on a reconciled statement). Does not issue a gateway refund. |
| `itflow_list_products` | Read | `GET products/read.php` | List ITFlow catalog Products and services with limit/offset pagination. |
| `itflow_get_product` | Read | `GET products/read.php` | Fetch a single ITFlow catalog Product by product_id. |
| `itflow_create_product` | Tier 1 (`write`) | `POST products/create.php` | Create a new Product or service in the ITFlow catalog. |
| `itflow_update_product` | Tier 1 (`write`) | `POST products/update.php` | Update fields on an existing ITFlow catalog Product. Omitted fields keep their current values. |
| `itflow_archive_product` | Tier 1 (`write`) | `POST products/archive.php` | Archive an active ITFlow Product (reversible via itflow_unarchive_product). |
| `itflow_unarchive_product` | Tier 1 (`write`) | `POST products/unarchive.php` | Restore an archived ITFlow Product. |
| `itflow_delete_product` | Tier 3 (`destructive`) | `POST products/delete.php` | Permanently delete an archived ITFlow Product. Irreversible; ITFlow requires the Product to be archived first. |
| `itflow_list_taxes` | Read | `GET taxes/read.php` | List configured ITFlow Tax rates and their components, optionally including archived Tax rates. |
| `itflow_get_tax` | Read | `GET taxes/read.php` | Fetch a single ITFlow Tax rate (active or archived) by tax_id, including its components. |
| `itflow_list_expenses` | Read | `GET expenses/read.php` | List ITFlow Expenses visible to the API Key Agent, optionally filtered by client_id (0 for company overhead). |
| `itflow_get_expense` | Read | `GET expenses/read.php` | Fetch a single ITFlow Expense by expense_id. |
| `itflow_create_expense` | Tier 1 (`write`) | `POST expenses/create.php` | Record a new ITFlow Expense (or refund via expense_refund_of_id) for company overhead (client_id 0/omitted) or a Client. |
| `itflow_update_expense` | Tier 1 (`write`) | `POST expenses/update.php` | Update fields on an existing ITFlow Expense. Pass client_id matching its current Client (0/omitted for overhead), and optionally expense_client_id to reassign it. |
| `itflow_delete_expense` | Tier 3 (`destructive`) | `POST expenses/delete.php` | Permanently delete an ITFlow Expense and its receipt (blocked for transfer legs, reimbursed Expenses, or reconciled items). Irreversible. |
| `itflow_list_accounts` | Read | `GET accounts/read.php` | List ITFlow financial Accounts (bank, card, cash, processor) with current calculated balances, optionally including archived Accounts. |
| `itflow_get_account` | Read | `GET accounts/read.php` | Fetch a single ITFlow financial Account (active or archived) by account_id. |
| `itflow_create_account` | Tier 1 (`write`) | `POST accounts/create.php` | Create a new ITFlow financial Account. |
| `itflow_update_account` | Tier 1 (`write`) | `POST accounts/update.php` | Update fields on an ITFlow financial Account. Omitted fields keep their current values. |
| `itflow_archive_account` | Tier 1 (`write`) | `POST accounts/archive.php` | Archive an active ITFlow financial Account while keeping its money and history (reversible via itflow_unarchive_account). |
| `itflow_unarchive_account` | Tier 1 (`write`) | `POST accounts/unarchive.php` | Restore an archived ITFlow financial Account. |
| `itflow_delete_account` | Tier 3 (`destructive`) | `POST accounts/delete.php` | Permanently delete an ITFlow financial Account that has no transactions or history. Irreversible. |

---

## Contracts Module (`contracts`)

Client agreements: Contracts (CRUD, activation/renewal/cancellation, signature requests, recurring billing links, hour draws) and Prepaid Hours Blocks.

| Tool | Safety Tier | ITFlow Endpoint | Description |
| --- | --- | --- | --- |
| `itflow_list_contracts` | Read | `GET contracts/read.php` | List ITFlow Contracts visible to the API Key Agent, optionally filtered by client_id, with limit/offset pagination. |
| `itflow_get_contract` | Read | `GET contracts/read.php` | Fetch a single ITFlow Contract by contract_id, including its prepaid hours summary/blocks and latest signature state. |
| `itflow_create_contract` | Tier 1 (`write`) | `POST contracts/create.php` | Create a new ITFlow Contract for a Client (as Draft by default, or Active from its start date). Never sends signature emails. |
| `itflow_update_contract` | Tier 1 (`write`) | `POST contracts/update.php` | Update fields on an ITFlow Contract. Omitted fields keep their current values. Changing wording on a Contract out for signature withdraws the pending request. |
| `itflow_activate_contract` | Tier 1 (`write`) | `POST contracts/activate.php` | Activate a Draft ITFlow Contract starting from start_date (starts its linked Recurring Invoice if present). |
| `itflow_renew_contract` | Tier 1 (`write`) | `POST contracts/renew.php` | Renew an ITFlow Contract to a new future end_date after its current end date (resumes a stopped linked Recurring Invoice). |
| `itflow_cancel_contract` | Tier 1 (`write`) | `POST contracts/cancel.php` | Cancel an Active ITFlow Contract effective after last_day (stops its linked Recurring Invoice after that day and withdraws any pending signing request). |
| `itflow_send_contract_for_signature` | Tier 2 (`external`) | `POST contracts/send.php` | External Action: Email a signing request link for an ITFlow Contract to a Client Contact or custom signer (to_name + to_email), or resend an existing waiting signing request via contract_signature_id. |
| `itflow_withdraw_contract_signature` | Tier 1 (`write`) | `POST contracts/withdraw.php` | Withdraw a pending Contract signing request so its signing link can no longer be used. |
| `itflow_link_contract_recurring_invoice` | Tier 1 (`write`) | `POST contracts/recurring.php` | Link an existing Recurring Invoice to a Contract (via recurring_invoice_id), or create and link a new Recurring Invoice (via item_name and amount). |
| `itflow_unlink_contract_recurring_invoice` | Tier 1 (`write`) | `POST contracts/unlink.php` | Unlink the Recurring Invoice currently attached to a Contract (the Recurring Invoice remains as-is). |
| `itflow_draw_contract_hours` | Tier 1 (`write`) | `POST contracts/draw.php` | Draw time from completed Tickets waiting to bill against a Client Contract prepaid hours (optionally limited to a single ticket_id). |
| `itflow_put_back_contract_hours` | Tier 1 (`write`) | `POST contracts/put_back.php` | Return a Ticket drawn prepaid hours back to the Contract so the Ticket time is billable normally again (blocked once the Ticket is invoiced). |
| `itflow_delete_contract` | Tier 3 (`destructive`) | `POST contracts/delete.php` | Permanently delete an ITFlow Contract (blocked if prepaid hours were drawn or the Contract was signed by both parties). Irreversible. |
| `itflow_add_contract_hours_block` | Tier 1 (`write`) | `POST contract_hours/create.php` | Add a block of prepaid support hours to a Draft, Active, or still-in-force Contract, optionally generating a Draft Invoice for them. |
| `itflow_delete_contract_hours_block` | Tier 3 (`destructive`) | `POST contract_hours/delete.php` | Permanently delete a prepaid hours block from a Contract (blocked if any Ticket time was drawn from it; any Invoice created for it stays). |

---

## Operations Module (`ops`)

Internal operations & metadata: Calendars, Calendar Events, Trips, Tags, Categories, Roles, and Agents (including Ticket time summaries).

| Tool | Safety Tier | ITFlow Endpoint | Description |
| --- | --- | --- | --- |
| `itflow_list_calendars` | Read | `GET calendars/read.php` | List ITFlow Calendars (IDs, names, and colors), optionally including archived Calendars. |
| `itflow_get_calendar` | Read | `GET calendars/read.php` | Fetch a single ITFlow Calendar by calendar_id. |
| `itflow_list_events` | Read | `GET events/read.php` | List ITFlow Calendar Events visible to the API Key Agent, optionally filtered by calendar_id, client_id, or date range (from/to). |
| `itflow_get_event` | Read | `GET events/read.php` | Fetch a single ITFlow Calendar Event by event_id, including its attendees. |
| `itflow_create_event` | Tier 1 (`write`) | `POST events/create.php` | Create an ITFlow Calendar Event without emailing calendar invitations (always sends send_invites=0; use itflow_send_event_invites to email attendees). |
| `itflow_update_event` | Tier 1 (`write`) | `POST events/update.php` | Update fields on an ITFlow Calendar Event without emailing attendees (always sends send_invites=0). Omitted fields keep their current values. |
| `itflow_send_event_invites` | Tier 2 (`external`) | `POST events/send.php` | External Action: Email calendar invitations (and updates to previously invited attendees) for an ITFlow Calendar Event. |
| `itflow_skip_event_occurrence` | Tier 2 (`external`) | `POST events/skip.php` | External Action: Skip a single date of a repeating Calendar Event and email an updated calendar invite to any attendees previously sent an invite. |
| `itflow_delete_event` | Tier 3 (`destructive`) | `POST events/delete.php` | Permanently delete an ITFlow Calendar Event and its attendees (emails cancellation notices to any previously invited attendees). Irreversible. |
| `itflow_list_trips` | Read | `GET trips/read.php` | List ITFlow mileage Trips visible to the API Key Agent, optionally filtered by client_id, user_id (driver Agent), or date range (from/to). |
| `itflow_get_trip` | Read | `GET trips/read.php` | Fetch a single ITFlow Trip by trip_id. |
| `itflow_create_trip` | Tier 1 (`write`) | `POST trips/create.php` | Log a new ITFlow mileage Trip (provide trip_miles, or both trip_start_odometer and trip_end_odometer). |
| `itflow_update_trip` | Tier 1 (`write`) | `POST trips/update.php` | Update fields on an existing ITFlow Trip. Omitted fields keep their current values. |
| `itflow_delete_trip` | Tier 3 (`destructive`) | `POST trips/delete.php` | Permanently delete an ITFlow Trip (blocked if reimbursed or already billed on an Invoice). Irreversible. |
| `itflow_list_tags` | Read | `GET tags/read.php` | List ITFlow Tags visible to the API Key Agent (or the Tags attached to a specific record when kind and record_id are provided). |
| `itflow_get_tag` | Read | `GET tags/read.php` | Fetch a single ITFlow Tag by tag_id, including tag_record_ids visible to the API Key Agent. |
| `itflow_create_tag` | Tier 1 (`write`) | `POST tags/create.php` | Create a new ITFlow Tag for a given record kind (requires an admin API Key Agent). |
| `itflow_update_record_tags` | Tier 1 (`write`) | `POST tags/update.php` | Set, add, or remove Tags on a specific ITFlow record (identified by kind and record_id). Returns the resulting Tag list and change summary. |
| `itflow_delete_tag` | Tier 3 (`destructive`) | `POST tags/delete.php` | Permanently delete an ITFlow Tag and remove it from all records (requires an admin API Key Agent; blocked if referenced by Recurring Invoice seat counting). Irreversible. |
| `itflow_list_categories` | Read | `GET categories/read.php` | List configured ITFlow Categories (Expense, Income, Referral, Ticket, asset_status, software_type, kb, etc.), optionally filtered by kind, category_name, or archived. |
| `itflow_get_category` | Read | `GET categories/read.php` | Fetch a single ITFlow Category (active or archived) by category_id. |
| `itflow_list_roles` | Read | `GET roles/read.php` | List ITFlow Agent Roles and their module permission levels (non-admin API Keys see only their own Agent Role). |
| `itflow_get_role` | Read | `GET roles/read.php` | Fetch a single ITFlow Agent Role and its module permission levels by role_id. |
| `itflow_list_agents` | Read | `GET technicians/read.php` | List ITFlow Agents (backed by technicians/read.php) with their Roles and status, optionally including archived Agents. |
| `itflow_get_agent` | Read | `GET technicians/read.php` | Fetch a single ITFlow Agent (active or archived) by technician_id. |
| `itflow_list_agent_time` | Read | `GET technicians/time.php` | Summarize time worked by ITFlow Agents on Tickets (backed by technicians/time.php), filtered by year, optional month, technician_id, or client_id. |
