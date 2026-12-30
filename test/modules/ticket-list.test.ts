import { describe, expect, it } from 'vitest';
import { ticketTools } from '../../src/modules/support/tickets.js';
import { createHarness, found, noResource } from '../helpers/module-harness.js';

type Ticket = Record<string, unknown> & { ticket_id: number };

const ticket = (id: number, fields: Record<string, unknown> = {}): Ticket => ({
  ticket_id: id,
  ticket_client_id: 1,
  ticket_subject: `Ticket ${id}`,
  ticket_assigned_to: 0,
  ticket_resolved_at: null,
  ticket_closed_at: null,
  ...fields,
});

/** Tickets 1 to n. */
const tickets = (n: number, fields: (id: number) => Record<string, unknown> = () => ({})) =>
  Array.from({ length: n }, (_, i) => ticket(i + 1, fields(i + 1)));

/** An ITFlow that lists like tickets/read.php: by ID ascending, filtered by Client only. */
function itflowWith(rows: Ticket[], beforeRequest: (n: number, offset: number) => void = () => {}) {
  let served = 0;
  const h = createHarness(ticketTools, (req) => {
    const query = req.parsedUrl.searchParams;
    const offset = Number(query.get('offset'));
    beforeRequest(++served, offset);
    const clientId = Number(query.get('client_id') ?? 0);
    const page = rows
      .filter((row) => !clientId || row.ticket_client_id === clientId)
      .slice(offset, offset + Number(query.get('limit')));
    return page.length === 0 ? noResource : found(...page);
  });
  return {
    ...h,
    list: async (args: Record<string, unknown> = {}) => {
      const result: Record<string, unknown> = await h.call('itflow_list_tickets', args);
      return {
        ...result,
        has_more: result.has_more,
        ids: (result.items as Ticket[]).map((row) => row.ticket_id),
      };
    },
    /** Records asked for, leaving out the one-record probes for the last page. */
    recordsRead: () =>
      h.requests
        .map((r) => Number(r.parsedUrl.searchParams.get('limit')))
        .filter((limit) => limit > 1)
        .reduce((sum, limit) => sum + limit, 0),
  };
}

const range = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, i) => from - i);

describe('itflow_list_tickets without filters', () => {
  it('returns an empty list when there are no Tickets', async () => {
    const itflow = itflowWith([]);
    expect(await itflow.call('itflow_list_tickets', {})).toEqual({
      count: 0, limit: 50, offset: 0, has_more: false, omitted_fields: ['ticket_details'], items: [],
    });
    expect(itflow.requests).toHaveLength(1);
  });

  it('returns the newest first, with a single request when all fit in one page', async () => {
    const itflow = itflowWith(tickets(120));
    const result = await itflow.list();
    expect(result).toMatchObject({ count: 50, limit: 50, offset: 0, has_more: true });
    expect(result.ids).toEqual(range(120, 71));
    expect(result).not.toHaveProperty('scan_complete');
    expect(itflow.requests).toHaveLength(1);
  });

  it.each([199, 200, 201, 400, 401, 1000, 1234])('starts at the newest of %i Tickets', async (n) => {
    const result = await itflowWith(tickets(n)).list({ limit: 3 });
    expect(result).toMatchObject({ ids: [n, n - 1, n - 2], has_more: true });
  });

  it.each([7, 200, 500])('reaches every Ticket by offset, %i at a time', async (limit) => {
    // More than the 2,000 records a filtered scan may read.
    const itflow = itflowWith(tickets(2345));
    const seen: number[] = [];
    let more = true;
    while (more) {
      const result = await itflow.list({ limit, offset: seen.length });
      expect(result.has_more).toBe(seen.length + result.ids.length < 2345);
      seen.push(...result.ids);
      more = result.has_more === true;
    }
    expect(seen).toEqual(range(2345, 1));
  });

  it('returns nothing for an offset past the oldest Ticket', async () => {
    const itflow = itflowWith(tickets(450));
    expect(await itflow.list({ offset: 450 })).toMatchObject({ count: 0, has_more: false });
  });

  it('limits the list to a Client', async () => {
    const itflow = itflowWith(tickets(900, (id) => ({ ticket_client_id: (id % 2) + 1 })));
    expect((await itflow.list({ client_id: 1, limit: 3 })).ids).toEqual([900, 898, 896]);
  });

  it('neither repeats nor misses a Ticket when older ones are deleted during the call', async () => {
    const rows = tickets(450);
    const itflow = itflowWith(rows, (_n, offset) => {
      // The last page has just been read; everything behind the deleted ones moves up.
      if (offset > 0 && offset < 400 && offset !== 200) rows.splice(0, rows.length === 450 ? 5 : 0);
    });
    expect((await itflow.list({ limit: 100 })).ids).toEqual(range(450, 351));
  });
});

describe('itflow_list_tickets with filters', () => {
  const resolved = { ticket_resolved_at: '2026-12-01 10:00:00' };
  const closed = { ticket_closed_at: '2026-12-02 10:00:00' };

  it('filters by state, from the timestamps', async () => {
    const itflow = itflowWith([
      ticket(1),
      ticket(2, resolved),
      ticket(3, { ...resolved, ...closed }),
      ticket(4, closed),
      ticket(5),
    ]);
    expect((await itflow.list({ state: 'open' })).ids).toEqual([5, 1]);
    expect((await itflow.list({ state: 'resolved' })).ids).toEqual([2]);
    expect((await itflow.list({ state: 'closed' })).ids).toEqual([4, 3]);
    expect(itflow.accepts('itflow_list_tickets', { state: 'pending' })).toBe(false);
  });

  it('filters by assigned Agent, with 0 for unassigned, whether ITFlow sends numbers or text', async () => {
    const itflow = itflowWith([
      ticket(1, { ticket_assigned_to: 0 }),
      ticket(2, { ticket_assigned_to: '7' }),
      ticket(3, { ticket_assigned_to: 7 }),
      ticket(4, { ticket_assigned_to: '0' }),
      ticket(5, { ticket_assigned_to: null }),
      ticket(6, { ticket_assigned_to: 77 }),
    ]);
    expect((await itflow.list({ ticket_assigned_to: 7 })).ids).toEqual([3, 2]);
    expect((await itflow.list({ ticket_assigned_to: 0 })).ids).toEqual([5, 4, 1]);
  });

  it('filters by part of the subject, ignoring case', async () => {
    const itflow = itflowWith([
      ticket(1, { ticket_subject: 'Office VPN drops' }),
      ticket(2, { ticket_subject: 'Printer (2nd floor)' }),
      ticket(3, { ticket_subject: 'vpn: new user' }),
      ticket(4, { ticket_subject: null }),
    ]);
    expect((await itflow.list({ ticket_subject: 'Vpn' })).ids).toEqual([3, 1]);
    expect((await itflow.list({ ticket_subject: '(2ND' })).ids).toEqual([2]);
  });

  it('combines filters with each other and with client_id', async () => {
    const match = { ticket_client_id: 2, ticket_assigned_to: 7, ticket_subject: 'VPN down' };
    const itflow = itflowWith([
      ticket(1, match),
      ticket(2, { ...match, ticket_client_id: 1 }),
      ticket(3, { ...match, ticket_assigned_to: 8 }),
      ticket(4, { ...match, ticket_subject: 'Printer' }),
      ticket(5, { ...match, ...closed }),
      ticket(6, match),
    ]);
    const filters = { client_id: 2, state: 'open', ticket_assigned_to: 7, ticket_subject: 'vpn' };
    expect((await itflow.list(filters)).ids).toEqual([6, 1]);
    // ITFlow ignores filters it does not know, so sending them would only mislead.
    expect(Object.fromEntries(itflow.requests[0]!.parsedUrl.searchParams)).toEqual({
      client_id: '2', limit: '200', offset: '0',
    });
  });

  it('counts limit and offset in matches', async () => {
    // Every tenth Ticket is open: 1230, 1220, ... 10.
    const itflow = itflowWith(tickets(1234, (id) => (id % 10 === 0 ? {} : closed)));
    const first = await itflow.list({ state: 'open', limit: 60 });
    expect(first).toMatchObject({ count: 60, has_more: true, scan_complete: true });
    expect(first.ids[0]).toBe(1230);
    expect(first.ids.at(-1)).toBe(640);

    const last = await itflow.list({ state: 'open', limit: 60, offset: 120 });
    expect(last).toMatchObject({ ids: [30, 20, 10], offset: 120, has_more: false, scan_complete: true });
  });

  it('stops reading once it has enough matches, and then does not rule out more', async () => {
    const itflow = itflowWith(tickets(1200));
    const result = await itflow.list({ state: 'open', limit: 200 });
    expect(result).toMatchObject({ count: 200, has_more: true, scan_complete: true });
    // First page while looking for the end, then the last page.
    expect(itflow.recordsRead()).toBe(400);
  });

  it.each([0, 200, 2000])('reports a complete scan when nothing matches among %i Tickets', async (n) => {
    const result = await itflowWith(tickets(n)).list({ state: 'closed' });
    expect(result).toMatchObject({ count: 0, has_more: false, scan_complete: true });
  });

  it('stops at 2,000 records and says that the scan is incomplete', async () => {
    // Ticket 1 is older than the newest 2,000, Ticket 2 is the last one inside.
    const itflow = itflowWith(tickets(2001, (id) => (id <= 2 ? {} : closed)));
    const result = await itflow.list({ state: 'open' });
    expect(result).toMatchObject({ ids: [2], has_more: true, scan_complete: false });
  });

  it('fails instead of returning part of the matches when a later request fails', async () => {
    const itflow = itflowWith(tickets(1000), (_n, offset) => {
      if (offset === 400) throw new Error('connection reset');
    });
    await expect(itflow.list({ state: 'closed' })).rejects.toThrow('connection reset');
  });

  it('keeps Tickets created or deleted during the scan from causing repeats or gaps', async () => {
    const rows = tickets(1000);
    let changed = false;
    const itflow = itflowWith(rows, (n, offset) => {
      if (offset === 600 && n > 5 && !changed) {
        changed = true;
        rows.splice(0, 3);
        rows.push(ticket(1001));
      }
    });
    const result = await itflow.list({ state: 'open', limit: 500 });
    expect(changed).toBe(true);
    expect(result.ids).toEqual(range(1000, 501));
  });
});

it('itflow_list_tickets describes its order, the cap and how to narrow a scan', () => {
  const { description } = ticketTools.find((tool) => tool.name === 'itflow_list_tickets')!;
  expect(description).toMatch(/newest first/);
  expect(description).toMatch(/2,000/);
  expect(description).toMatch(/scan_complete.*client_id/);
});

describe('Ticket bodies', () => {
  const row = ticket(1, {
    ticket_details: '<p>Long body</p>',
    ticket_priority: 'High',
    ticket_billable: '1',
    ticket_vendor_id: null,
  });

  it.each([{}, { state: 'open' }])('are left out of the list, and named, with arguments %o', async (args) => {
    const result = await itflowWith([row]).call('itflow_list_tickets', args);
    expect(result.omitted_fields).toEqual(['ticket_details']);
    expect(result.items).toEqual([{
      ticket_id: 1,
      ticket_client_id: 1,
      ticket_subject: 'Ticket 1',
      ticket_assigned_to: 0,
      ticket_resolved_at: null,
      ticket_closed_at: null,
      ticket_priority: 'High',
      ticket_billable: '1',
      ticket_vendor_id: null,
    }]);
  });

  it('are still returned by itflow_get_ticket, which the list description points to', async () => {
    const h = createHarness(ticketTools, () => found(row));
    expect(await h.call('itflow_get_ticket', { ticket_id: 1 })).toEqual({ item: row });
    const { description } = ticketTools.find((tool) => tool.name === 'itflow_list_tickets')!;
    expect(description).toMatch(/ticket_details.*itflow_get_ticket/);
  });
});
