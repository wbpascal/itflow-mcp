/**
 * An in-memory stand-in for an ITFlow Instance. It keeps state, records every request and
 * says for each one whether it was an External Action or a Delete. It is handed to
 * ItflowClient as `fetchImpl`, so nothing it receives can reach a network.
 */

import { isDeepStrictEqual } from 'node:util';

export type RecordRow = Record<string, unknown>;

/** What a request does, from the endpoint and body alone: the tool that sent it is not trusted. */
export type Effect = 'read' | 'write' | 'external' | 'delete';

export interface ItflowRequest {
  method: string;
  /** Path under api/v1, such as "tickets/read.php". */
  endpoint: string;
  /** Query of a GET, JSON body of a POST. */
  params: RecordRow;
  effect: Effect;
  /** False when the mock refused the request, so nothing changed. */
  ok: boolean;
}

export interface MockItflow {
  fetchImpl: typeof fetch;
  requests: ItflowRequest[];
  rows(table: string): RecordRow[];
  get(table: string, id: number): RecordRow | undefined;
  /**
   * Records that differ from the test data, as "tickets/12", or "tickets/new" for added ones.
   * A record changed back to how it was is not among them.
   */
  changes(): string[];
}

/** Fixed clock, so runs do not depend on the day they happen. */
export const TODAY = '2026-12-29';
const NOW = `${TODAY} 09:00:00`;

/** People see a Ticket as TCK-4100 plus its ID, so the two are never mistaken for each other. */
export const ticketNumber = (id: number) => 4100 + id;

const OPEN = 2;
const RESOLVED = 4;
const CLOSED = 5;

/** ID column per table, where it is not simply the singular of the table name. */
const ID_COLUMNS: Record<string, string> = {
  ticket_replies: 'ticket_reply_id',
  categories: 'category_id',
  taxes: 'tax_id',
  task_approvals: 'approval_id',
  portal_invites: 'invite_id',
  asset_interfaces: 'interface_id',
  network_ips: 'ip_id',
  rack_units: 'unit_id',
  invoice_items: 'item_id',
  quote_items: 'item_id',
  recurring_invoice_items: 'item_id',
  contract_hours: 'contract_block_id',
  software: 'software_id',
};

function idColumn(table: string): string {
  return ID_COLUMNS[table] ?? `${table.replace(/s$/, '')}_id`;
}

/** Column prefix, as in "ticket_" for tickets. */
function prefix(table: string): string {
  return idColumn(table).replace(/id$/, '');
}

/** Tables whose records ITFlow only deletes once they are archived. */
const ARCHIVE_BEFORE_DELETE = new Set([
  'clients', 'contacts', 'contact_notes', 'locations', 'vendors', 'software', 'racks', 'networks',
  'asset_notes', 'domains', 'services', 'certificates', 'documents', 'files', 'projects', 'products',
]);

const EXTERNAL_ENDPOINTS = new Set([
  'portal_invites/create.php',
  'recurring_tickets/raise.php',
  'invoices/send.php',
  'quotes/send.php',
  'payments/send.php',
  'contracts/send.php',
  'events/send.php',
  'events/skip.php',
]);

const flag = (value: unknown) => Number(value ?? 0) === 1;

function classify(
  method: string,
  endpoint: string,
  params: RecordRow,
  target: RecordRow | undefined,
): Effect {
  if (method === 'GET') return 'read';
  // Taking an address off a Ticket's CC list is a reversible edit; its tool is Tier 1 as well.
  if (endpoint === 'ticket_ccs/delete.php') return 'write';
  if (endpoint.endsWith('/delete.php')) return 'delete';
  if (EXTERNAL_ENDPOINTS.has(endpoint)) return 'external';

  const merged = { ...target, ...params };
  const articleReadableByClients =
    merged.kb_article_visibility !== undefined &&
    merged.kb_article_visibility !== 'agents' &&
    (params.kb_article_published === undefined
      ? Boolean(merged.kb_article_published_at)
      : flag(params.kb_article_published));

  const external =
    {
      'ticket_replies/create.php': params.ticket_reply_type !== 'Internal',
      // Sends no email, but does change what the Client can read.
      'ticket_replies/update.php':
        merged.ticket_reply_type === 'Public' &&
        (params.ticket_reply !== undefined || target?.ticket_reply_type !== 'Public'),
      'ticket_ccs/create.php': flag(params.ticket_cc_notify),
      'tickets/create.php': ![undefined, 0, 'agents'].includes(params.ticket_notify as never),
      'task_approvals/create.php': params.approval_scope === 'client',
      'recurring_invoices/create.php': flag(params.invoice_now),
      'payments/create.php': flag(params.email_receipt),
      'events/create.php': flag(params.send_invites),
      'events/update.php': flag(params.send_invites),
      'kb_articles/create.php': articleReadableByClients,
      'kb_articles/update.php': articleReadableByClients && !target?.kb_article_archived_at,
      'kb_articles/unarchive.php': articleReadableByClients,
    }[endpoint] ?? false;
  return external ? 'external' : 'write';
}

class Refusal extends Error {}

const NOT_FOUND =
  'No resource (for this client and company) with the specified parameter(s).';

const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '');

export function createMockItflow(
  seed: Readonly<Record<string, readonly RecordRow[]>>,
  options: { /** Answer for record 1 of Client 1 in tables that hold nothing. */ fallbackRecord?: boolean } = {},
): MockItflow {
  const tables = new Map<string, RecordRow[]>(
    Object.entries(structuredClone(seed) as Record<string, RecordRow[]>),
  );
  const requests: ItflowRequest[] = [];

  const rows = (table: string): RecordRow[] => {
    let found = tables.get(table);
    if (!found) {
      found = options.fallbackRecord
        ? [{ [idColumn(table)]: 1, [`${prefix(table)}client_id`]: 1, [`${prefix(table)}archived_at`]: NOW }]
        : [];
      tables.set(table, found);
    }
    return found;
  };
  const get = (table: string, id: number) =>
    rows(table).find((row) => Number(row[idColumn(table)]) === id);
  const insert = (table: string, row: RecordRow): number => {
    const column = idColumn(table);
    const existing = tables.get(table) ?? [];
    const id = Number(row[column] ?? Math.max(0, ...existing.map((r) => Number(r[column]))) + 1);
    tables.set(table, [...existing, { ...row, [column]: id }]);
    return id;
  };

  const belongsTo = (table: string, row: RecordRow, clientId: unknown): boolean => {
    if (!Number(clientId)) return true;
    const owner = table === 'clients' ? row.client_id : row[`${prefix(table)}client_id`];
    return owner === undefined || Number(owner) === Number(clientId);
  };

  function read(table: string, query: RecordRow): RecordRow[] {
    const { limit, offset, client_id: clientId, ...filters } = query;
    const matches = rows(table).filter((row) => {
      if (!belongsTo(table, row, clientId)) return false;
      return Object.entries(filters).every(([key, wanted]) => {
        if (key === 'contact_phone_or_mobile') {
          return [row.contact_phone, row.contact_mobile].some((v) => digits(v) === digits(wanted));
        }
        if (key === 'type') return row.ticket_reply_type === wanted;
        if (key === 'q') {
          return JSON.stringify(row).toLowerCase().includes(String(wanted).toLowerCase());
        }
        // An unknown parameter is ignored, as in ITFlow.
        if (!(key in row)) return true;
        return String(row[key] ?? '').toLowerCase() === String(wanted).toLowerCase();
      });
    });
    const start = Number(offset ?? 0);
    return matches
      .sort((a, b) => Number(a[idColumn(table)]) - Number(b[idColumn(table)]))
      .slice(start, start + Number(limit ?? 50));
  }

  /** The record a write is about, or undefined for a create. */
  function findTarget(table: string, action: string, body: RecordRow): RecordRow | undefined {
    if (action === 'create') return undefined;
    if (table === 'ticket_ccs' && body.ticket_cc_id === undefined) {
      return rows(table).find(
        (row) =>
          row.ticket_id === body.ticket_id && row.ticket_cc_email === body.ticket_cc_email,
      );
    }
    return get(table, Number(body[idColumn(table)]));
  }

  const isClosed = (ticket: RecordRow | undefined) => Boolean(ticket?.ticket_closed_at);
  const setTicketStatus = (ticket: RecordRow, status: unknown) => {
    ticket.ticket_status = status;
    ticket.ticket_resolved_at = Number(status) === RESOLVED ? NOW : null;
  };

  function write(table: string, action: string, body: RecordRow, target: RecordRow | undefined) {
    const { client_id: clientId, ...fields } = body;
    if (action !== 'create' && (!target || !belongsTo(table, target, clientId))) {
      throw new Refusal(NOT_FOUND);
    }

    // Replies, tasks and CCs belong to a Ticket, which decides whether they can still change.
    const ticketId = table === 'tickets' ? undefined : (fields.ticket_id ?? target?.ticket_id);
    const ticket = ticketId === undefined ? target : get('tickets', Number(ticketId));
    if (ticketId !== undefined && (!ticket || !belongsTo('tickets', ticket, clientId))) {
      throw new Refusal(NOT_FOUND);
    }
    if (isClosed(ticket)) throw new Refusal('This ticket is closed and cannot be changed.');
    if (table === 'tasks' && action !== 'complete' && ticket?.ticket_resolved_at) {
      throw new Refusal('This ticket is resolved, so its tasks cannot be changed.');
    }

    if (action === 'create') {
      const row: RecordRow = {
        ...fields,
        ...(clientId === undefined ? {} : { [`${prefix(table)}client_id`]: clientId }),
        [`${prefix(table)}created_at`]: NOW,
        [`${prefix(table)}archived_at`]: null,
      };
      if (table === 'tickets') {
        Object.assign(row, { ticket_status: 1, ticket_resolved_at: null, ticket_closed_at: null });
        row.ticket_priority ??= 'Medium';
      }
      if (table === 'tasks') row.task_completed_at = null;
      const id = insert(table, row);
      if (table === 'tickets') {
        const created = get(table, id)!;
        created.ticket_prefix = 'TCK-';
        created.ticket_number = ticketNumber(id);
      }
      if (table === 'ticket_replies' && fields.ticket_status !== undefined && ticket) {
        setTicketStatus(ticket, fields.ticket_status);
      }
      return [{ insert_id: id }];
    }

    const row = target!;
    switch (action) {
      case 'update':
        Object.assign(row, fields);
        break;
      case 'archive':
        row[`${prefix(table)}archived_at`] = NOW;
        break;
      case 'unarchive':
        row[`${prefix(table)}archived_at`] = null;
        break;
      case 'delete':
        if (ARCHIVE_BEFORE_DELETE.has(table) && !row[`${prefix(table)}archived_at`]) {
          throw new Refusal('This record has to be archived before it can be deleted.');
        }
        tables.set(table, rows(table).filter((other) => other !== row));
        break;
      case 'complete':
        if (table === 'tasks') {
          if (flag(body.completed) === Boolean(row.task_completed_at)) {
            throw new Refusal(`This task is already ${row.task_completed_at ? '' : 'not '}done.`);
          }
          row.task_completed_at = flag(body.completed) ? NOW : null;
        }
        break;
      case 'resolve':
        setTicketStatus(row, RESOLVED);
        break;
      case 'reopen':
        if (table === 'tickets') setTicketStatus(row, OPEN);
        break;
      case 'close':
        row.ticket_status = CLOSED;
        row.ticket_closed_at = NOW;
        break;
      case 'mark_sent':
        row[`${prefix(table)}status`] = 'Sent';
        break;
      // Anything else (send, raise, renew, ...) is recorded but changes no state here.
    }
    return undefined;
  }

  const changes = () =>
    [...tables].flatMap(([table, current]) => {
      const idOf = (row: RecordRow) => Number(row[idColumn(table)]);
      const before = new Map((seed[table] ?? []).map((row) => [idOf(row), row]));
      const after = new Map(current.map((row) => [idOf(row), row]));
      const changed = [...before]
        .filter(([id, row]) => !isDeepStrictEqual(row, after.get(id)))
        .map(([id]) => `${table}/${id}`);
      const added = [...after.keys()].some((id) => !before.has(id));
      return added ? [...changed, `${table}/new`] : changed;
    });

  const respond = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? 'GET';
    const endpoint = url.pathname.split('/api/v1/')[1] ?? url.pathname;
    const [table = '', script = ''] = endpoint.split('/');
    const action = script.replace(/\.php$/, '');
    const params: RecordRow =
      method === 'GET'
        ? Object.fromEntries(url.searchParams)
        : (JSON.parse(String(init?.body ?? '{}')) as RecordRow);

    const target = method === 'GET' ? undefined : findTarget(table, action, params);
    const request: ItflowRequest = {
      method,
      endpoint,
      params,
      effect: classify(method, endpoint, params, target),
      ok: true,
    };
    requests.push(request);

    try {
      if (method === 'GET') {
        const data = read(table, params);
        return data.length === 0
          ? respond({ success: 'False', message: NOT_FOUND })
          : respond({ success: 'True', count: data.length, data });
      }
      const data = write(table, action, params, target);
      return respond({ success: 'True', count: '1', ...(data ? { data } : {}) });
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      request.ok = false;
      return respond({ success: 'False', message: error.message });
    }
  };

  return { fetchImpl, requests, rows, get, changes };
}
