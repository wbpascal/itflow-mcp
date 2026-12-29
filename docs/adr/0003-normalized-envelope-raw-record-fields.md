# Normalized response envelopes with raw ITFlow record fields

ITFlow's `api/v1/` endpoints return string booleans (`"success": "True"`/`"False"`), always wrap `data` in an array even for single-ID lookups, and omit total counts during pagination (`limit`/`offset`). `itflow-mcp` normalizes the outer envelope into `{ count, limit, offset, has_more, items }` (or `{ item }` for single-record gets) and turns `"success": "False"` into an MCP error (`isError: true`) surfacing ITFlow's `message`, while leaving inner record fields in ITFlow's exact snake_case column names (`client_id`, `ticket_subject`, `asset_serial`). This avoids fragile per-field camelCase remapping across ~28 schema-less PHP endpoints and preserves 1:1 parity with ITFlow's own API documentation.

## Amendment (2026-12-29): large bodies are left out of lists

ITFlow's list endpoints return every column, so a page of Tickets or Documents carries every full body and can use more context than all tool definitions together. `itflow_list_tickets` and `itflow_list_documents` therefore leave out the body fields and name them in the envelope, so an assistant knows to fetch the record with the matching `get` tool. Fields that are returned keep ITFlow's exact names and values.
