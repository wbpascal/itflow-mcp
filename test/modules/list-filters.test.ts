import { describe, expect, it } from 'vitest';
import { invoiceTools } from '../../src/modules/billing/invoices.js';
import { quoteTools } from '../../src/modules/billing/quotes.js';
import { documentTools } from '../../src/modules/docs/documents.js';
import { projectTools } from '../../src/modules/support/projects.js';
import { listHarness, type Row } from '../helpers/list-harness.js';

/** Records 1 to n of Client 1. */
const records = (prefix: string, n: number, fields: (id: number) => Row = () => ({})): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    [`${prefix}id`]: i + 1,
    [`${prefix}client_id`]: 1,
    ...fields(i + 1),
  }));

describe.each([
  {
    tools: invoiceTools,
    tool: 'itflow_list_invoices',
    prefix: 'invoice_',
    statuses: ['Draft', 'Sent', 'Viewed', 'Partial', 'Paid', 'Cancelled', 'Non-Billable'],
    // Overdue follows from the due date; ITFlow does not store it.
    unknown: ['Overdue', 'draft', ''],
  },
  {
    tools: quoteTools,
    tool: 'itflow_list_quotes',
    prefix: 'quote_',
    statuses: ['Draft', 'Sent', 'Viewed', 'Accepted', 'Declined', 'Invoiced'],
    unknown: ['Expired', 'draft', ''],
  },
])('$tool', ({ tools, tool, prefix, statuses, unknown }) => {
  const status = `${prefix}status`;
  const itflowWith = (rows: Row[]) => listHarness({ tools, tool, prefix }, rows);

  it('lists newest first, without a cap when there is no status filter', async () => {
    const itflow = itflowWith(records(prefix, 2345));
    const newest = await itflow.list({ limit: 3 });
    expect(newest).toMatchObject({ ids: [2345, 2344, 2343], has_more: true });
    expect(newest).not.toHaveProperty('scan_complete');
    expect(await itflow.list({ limit: 3, offset: 2343 })).toMatchObject({ ids: [2, 1], has_more: false });
  });

  it.each(statuses)('filters by status %s', async (wanted) => {
    const itflow = itflowWith(records(prefix, statuses.length, (id) => ({ [status]: statuses[id - 1] })));
    expect(await itflow.list({ [status]: wanted })).toMatchObject({
      ids: [statuses.indexOf(wanted) + 1], has_more: false, scan_complete: true,
    });
  });

  it('accepts only statuses ITFlow stores', () => {
    const { accepts } = itflowWith([]);
    for (const value of unknown) expect(accepts(tool, { [status]: value }), value).toBe(false);
  });

  it('combines the status with client_id, and sends ITFlow only the latter', async () => {
    const itflow = itflowWith(
      records(prefix, 8, (id) => ({
        [`${prefix}client_id`]: id % 2 ? 1 : 2,
        [status]: id <= 4 ? 'Sent' : 'Draft',
      })),
    );
    expect((await itflow.list({ client_id: 2, [status]: 'Sent' })).ids).toEqual([4, 2]);
    expect(Object.fromEntries(itflow.requests[0]!.parsedUrl.searchParams)).toEqual({
      client_id: '2', limit: '200', offset: '0',
    });
  });

  it('stops at the newest 2,000 records and says that the scan is incomplete', async () => {
    const itflow = itflowWith(records(prefix, 2001, (id) => ({ [status]: id <= 2 ? 'Draft' : 'Sent' })));
    expect(await itflow.list({ [status]: 'Draft' })).toMatchObject({
      ids: [2], has_more: true, scan_complete: false,
    });
  });

  it('describes its order, the cap and how to narrow a scan', () => {
    const { description } = tools.find((t) => t.name === tool)!;
    expect(description).toMatch(/newest first/);
    expect(description).toMatch(/newest 2,000.*scan_complete.*client_id/);
  });
});

const completed = { project_completed_at: '2026-12-01 10:00:00' };

describe.each([
  {
    tools: documentTools,
    tool: 'itflow_list_documents',
    prefix: 'document_',
    filter: { document_name: 'vpn' },
    match: { document_name: 'Office VPN setup' },
    other: { document_name: 'Printer' },
  },
  {
    tools: projectTools,
    tool: 'itflow_list_projects',
    prefix: 'project_',
    filter: { state: 'open' },
    match: { project_completed_at: null },
    other: completed,
  },
])('$tool', ({ tools, tool, prefix, filter, match, other }) => {
  const itflowWith = (rows: Row[], beforeRequest?: (n: number, offset: number) => void) =>
    listHarness({ tools, tool, prefix }, rows, beforeRequest);

  it('passes a list without filters straight to ITFlow, oldest first', async () => {
    const itflow = itflowWith(records(prefix, 2345));
    const result = await itflow.list({ limit: 3, offset: 2100 });
    expect(result).toMatchObject({ ids: [2101, 2102, 2103], has_more: true });
    expect(result).not.toHaveProperty('scan_complete');
    expect(itflow.requests).toHaveLength(1);
  });

  it('combines the filter with client_id, and sends ITFlow only the latter', async () => {
    const itflow = itflowWith(
      records(prefix, 8, (id) => ({
        [`${prefix}client_id`]: id % 2 ? 1 : 2,
        ...(id <= 4 ? match : other),
      })),
    );
    expect(await itflow.list({ client_id: 2, ...filter })).toMatchObject({
      ids: [2, 4], has_more: false, scan_complete: true,
    });
    expect(itflow.sent()).toEqual([
      ['GET', expect.any(String), { client_id: '2', limit: '200', offset: '0' }],
    ]);
  });

  it('counts limit and offset in matches', async () => {
    // Every tenth record matches: 10, 20, ... 1230.
    const rows = records(prefix, 1234, (id) => (id % 10 === 0 ? match : other));
    const first = await itflowWith(rows).list({ ...filter, limit: 60 });
    expect(first).toMatchObject({ count: 60, limit: 60, has_more: true, scan_complete: true });
    expect([first.ids[0], first.ids.at(-1)]).toEqual([10, 600]);
    expect(await itflowWith(rows).list({ ...filter, limit: 60, offset: 120 })).toMatchObject({
      ids: [1210, 1220, 1230], offset: 120, has_more: false, scan_complete: true,
    });
  });

  it('stops reading once it has enough matches', async () => {
    const itflow = itflowWith(records(prefix, 1200, () => match));
    expect(await itflow.list({ ...filter, limit: 200 })).toMatchObject({
      count: 200, has_more: true, scan_complete: true,
    });
    expect(itflow.recordsRead()).toBe(200);
  });

  it('does not promise more when the last match fills the page at the end of the records', async () => {
    const itflow = itflowWith(records(prefix, 200, (id) => (id > 150 ? match : other)));
    expect(await itflow.list({ ...filter, limit: 50 })).toMatchObject({
      count: 50, has_more: false, scan_complete: true,
    });
  });

  it.each([0, 199, 200, 2000])('reports a complete scan when nothing matches among %i records', async (n) => {
    const result = await itflowWith(records(prefix, n, () => other)).list(filter);
    expect(result).toMatchObject({ count: 0, has_more: false, scan_complete: true });
  });

  it('stops at the oldest 2,000 records and says that the scan is incomplete', async () => {
    const itflow = itflowWith(records(prefix, 2001, (id) => (id >= 2000 ? match : other)));
    expect(await itflow.list(filter)).toMatchObject({
      ids: [2000], has_more: true, scan_complete: false,
    });
    expect(itflow.recordsRead()).toBe(2000);
  });

  it('fails instead of returning part of the matches when a later request fails', async () => {
    const itflow = itflowWith(records(prefix, 1000, () => other), (_n, offset) => {
      if (offset === 400) throw new Error('connection reset');
    });
    await expect(itflow.list(filter)).rejects.toThrow('connection reset');
  });

  it('describes the cap and how to narrow a scan', () => {
    const { description } = tools.find((t) => t.name === tool)!;
    expect(description).toMatch(/oldest 2,000.*scan_complete.*newer.*client_id/);
  });
});

it('itflow_list_documents filters by part of the name, ignoring case, and still leaves out bodies', async () => {
  const names = ['Office VPN setup', 'Printer (2nd floor)', 'vpn: new user', null];
  const itflow = listHarness(
    { tools: documentTools, tool: 'itflow_list_documents', prefix: 'document_' },
    records('document_', 4, (id) => ({ document_name: names[id - 1], document_content: '<p>Long</p>' })),
  );
  expect((await itflow.list({ document_name: 'Vpn' })).ids).toEqual([1, 3]);
  expect((await itflow.list({ document_name: '(2ND' })).ids).toEqual([2]);
  expect(itflow.accepts('itflow_list_documents', { document_name: '' })).toBe(false);

  const result = await itflow.call('itflow_list_documents', { document_name: 'printer' });
  expect(result.omitted_fields).toContain('document_content');
  expect(result.items).toEqual([
    { document_id: 2, document_client_id: 1, document_name: 'Printer (2nd floor)' },
  ]);
});

it('itflow_list_projects filters by open or completed, whether or not a Project is archived', async () => {
  const archived = { project_archived_at: '2026-12-02 10:00:00' };
  const fields: Row[] = [{ project_completed_at: null }, completed, archived, { ...completed, ...archived }];
  const itflow = listHarness(
    { tools: projectTools, tool: 'itflow_list_projects', prefix: 'project_' },
    records('project_', 4, (id) => fields[id - 1]!),
  );
  expect((await itflow.list({ state: 'open' })).ids).toEqual([1, 3]);
  expect((await itflow.list({ state: 'completed' })).ids).toEqual([2, 4]);
  expect(itflow.accepts('itflow_list_projects', { state: 'archived' })).toBe(false);
});
