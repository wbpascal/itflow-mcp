# Filter and order lists inside the MCP server

Several ITFlow list endpoints, including `tickets/read.php`, accept no filter beyond the Client, always sort by ID ascending, and report no total. A plain list call therefore returns the oldest records, and a question like "which Tickets are open?" would make the assistant page through everything. For selected lists (Tickets, Invoices, Quotes, Documents, Projects) `itflow-mcp` pages through ITFlow itself and returns only the matches.

## Considered Options

- **Filters in upstream ITFlow**: the better long-term fix, but it depends on upstream and would not help Instances running older versions.
- **Leaving it to the assistant**: costs far more context, and an assistant that stops early gives a wrong answer without noticing.

## Consequences

- One tool call can cause several ITFlow requests. For newest-first lists the server first probes for the last page, then reads backwards.
- A scan reads at most 2,000 records. When it stops at that cap, the response says `scan_complete: false`, because an incomplete result must never look like a complete one.
- The Ticket, Invoice and Quote lists return newest first even without filters, unlike the ITFlow endpoints behind them. Documents and Projects keep ITFlow's order, so their scans cover the oldest records and need no probing for the last page.
- One exception to the rule above: if records are deleted or archived while a Document or Project scan runs, it can miss as many later ones and still say `scan_complete: true`. ITFlow offers no way to notice this.
