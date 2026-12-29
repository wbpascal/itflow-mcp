# ITFlow MCP

An MCP server exposing a self-hosted ITFlow instance's REST API (`api/v1/`) to AI assistants.

## Deployment & Access

**Instance**:
A single self-hosted ITFlow deployment targeted by one running `itflow-mcp` process.
_Avoid_: Server, host, tenant, environment

**Agent**:
An ITFlow staff user whose assigned role and client permissions govern what an API Key can read or change.
_Avoid_: Tech, technician, staff, operator

**API Key**:
A credential bound to an ITFlow Agent (and optionally scoped to a single Client) sent via `X-API-Key` to authenticate API requests.
_Avoid_: Token, secret, password

**Module**:
A logical group of related ITFlow resources (`clients`, `support`, `docs`, `billing`, `contracts`, or `ops`) that can be enabled or disabled together at startup.
_Avoid_: Plugin, pack, namespace

**Core Preset**:
A small selection of the most used tools across several Modules, for AI assistants that load every tool up front. It is not itself a Module.
_Avoid_: Core module, lite mode, minimal profile

**External Action**:
An ITFlow write operation that sends communications or triggers effects outside the Instance, such as emailing an invoice, sending a Public Reply to a Contact, or making content readable by Clients or the public.
_Avoid_: Side effect, notification, broadcast

**Internal Note**:
A staff-only comment recorded on a Ticket that remains inside ITFlow and does not notify the Contact.
_Avoid_: Private reply, comment, memo

**Public Reply**:
A customer-facing response posted to a Ticket that notifies the Contact externally; classified as an External Action.
_Avoid_: Ticket reply, message, response

## ITFlow Entities

**Client**:
A customer organization managed inside ITFlow; almost all other records belong to a Client.
_Avoid_: Customer, company, organization, account

**Contact**:
An individual person associated with a Client.
_Avoid_: User, person, end-user

**Portal Invite**:
An emailed, expiring invitation for a Contact to set up sign-in to ITFlow's client portal; it grants no access until accepted.
_Avoid_: Sign-up, registration, calendar invite

**Asset**:
A physical or virtual hardware device tracked for a Client.
_Avoid_: Device, machine, host, hardware

**Software**:
A tracked application or license assigned to a Client or Asset.
_Avoid_: License, app, application

**Software Key**:
A per-seat activation key attached to a Software record and optionally handed to Assets or Contacts. Readable through the Software Key tools under the Agent's permissions; not part of the Credential Vault.
_Avoid_: License key, serial, credential

**Service**:
A logical business service documented in ITFlow that links Assets, Contacts, Vendors, and Documents.
_Avoid_: App, system, component

**File**:
An uploaded file stored for a Client, such as a configuration backup or PDF. Unlike a Document, its content is not written or edited in ITFlow.
_Avoid_: Attachment, upload, document

**Folder**:
A container that organizes a Client's Files and Documents, optionally nested inside another Folder.
_Avoid_: Directory, category

**Knowledge Base Article**:
An article written once for use across Clients, readable by Agents only, by chosen Clients, or by anyone. Unlike a Document, it does not belong to a Client.
_Avoid_: KB doc, help page, document

**Task Approval**:
A request for a Contact or another Agent to approve a Ticket task before it can be completed; it is pending, approved, or declined. `itflow-mcp` can request and delete Task Approvals but never give them.
_Avoid_: Sign-off, authorization, confirmation

**Archive**:
A reversible soft-disable of an ITFlow record, restorable via unarchive.
_Avoid_: Soft delete, hide, disable

**Delete**:
Permanent, irreversible removal of an ITFlow record (which ITFlow often requires to be archived first).
_Avoid_: Remove, purge, archive

**Credential Vault**:
ITFlow's encrypted password and login store, which requires a separate decryption password and is explicitly excluded from `itflow-mcp`.
_Avoid_: Passwords, secrets, logins
