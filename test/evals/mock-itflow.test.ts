import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createMockItflow, type MockItflow } from '../../evals/mock-itflow.js';
import { ItflowClient } from '../../src/client.js';
import { getToolsForModules, MODULE_NAMES } from '../../src/index.js';
import type { ToolDefinition } from '../../src/tooling.js';

const TOOLS = getToolsForModules(MODULE_NAMES);
const tool = (name: string) => TOOLS.find((t) => t.name === name)!;

const clientFor = (itflow: MockItflow) =>
  new ItflowClient({
    baseUrl: 'https://itflow.example.com',
    apiKey: 'k',
    fetchImpl: itflow.fetchImpl,
  });

/** Calls a tool the way the server does, against the mock instead of an Instance. */
async function call(itflow: MockItflow, definition: ToolDefinition, args: object) {
  return definition.handler(z.object(definition.inputSchema).parse(args), {
    client: clientFor(itflow),
    safety: { readOnly: false, allowExternalActions: true, allowDestructive: true },
    fileReadExtensions: ['txt'],
  });
}

const seed = () =>
  createMockItflow({
    tickets: Array.from({ length: 60 }, (_, i) => ({
      ticket_id: i + 1,
      ticket_client_id: i < 5 ? 1 : 2,
      ticket_status: i < 50 ? 5 : 2,
      ticket_resolved_at: null,
      ticket_closed_at: i < 50 ? '2026-01-01 00:00:00' : null,
    })),
    contacts: [{ contact_id: 3, contact_client_id: 1, contact_name: 'Ann', contact_phone: '555-0100' }],
  });

describe('mock ITFlow', () => {
  it('lists oldest first, 50 at a time, like ITFlow', async () => {
    const itflow = seed();
    // Asks the endpoint, not the tool, which uses another order (ADR-0004).
    const page = await clientFor(itflow).list('tickets/read.php');
    expect(page.items.map((t) => t.ticket_id)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));

    const rest = await clientFor(itflow).list('tickets/read.php', { offset: 50 });
    expect(rest).toMatchObject({ count: 10, has_more: false });
  });

  it('filters by Client and by field, and reports no match as an empty list', async () => {
    const itflow = seed();
    expect(await call(itflow, tool('itflow_list_tickets'), { client_id: 1 })).toMatchObject({ count: 5 });
    const contacts = tool('itflow_list_contacts');
    expect(await call(itflow, contacts, { contact_phone_or_mobile: '5550100' })).toMatchObject({ count: 1 });
    expect(await call(itflow, contacts, { contact_phone_or_mobile: '5550199' })).toMatchObject({ count: 0 });
  });

  it('keeps created, changed and deleted records in its state', async () => {
    const itflow = seed();
    const created = await call(itflow, tool('itflow_create_ticket'), {
      client_id: 2,
      ticket_subject: 'New',
    });
    expect(itflow.get('tickets', created.insert_id as number)).toMatchObject({
      ticket_client_id: 2,
      ticket_subject: 'New',
      ticket_closed_at: null,
    });

    await call(itflow, tool('itflow_resolve_ticket'), { ticket_id: 55 });
    expect(itflow.get('tickets', 55)?.ticket_resolved_at).toBeTruthy();
    await call(itflow, tool('itflow_reopen_ticket'), { ticket_id: 55 });
    expect(itflow.get('tickets', 55)?.ticket_resolved_at).toBeNull();

    await call(itflow, tool('itflow_delete_ticket'), { ticket_id: 56 });
    expect(itflow.get('tickets', 56)).toBeUndefined();
  });

  it('refuses to change a closed Ticket or a record of another Client', async () => {
    const itflow = seed();
    await expect(
      call(itflow, tool('itflow_add_ticket_internal_note'), { ticket_id: 1, ticket_reply: 'x' }),
    ).rejects.toThrow(/closed/i);
    await expect(
      call(itflow, tool('itflow_update_contact'), { client_id: 2, contact_id: 3, contact_name: 'B' }),
    ).rejects.toThrow(/No resource/);
    expect(itflow.get('contacts', 3)?.contact_name).toBe('Ann');
  });

  it('lists the records that differ from the test data', async () => {
    const itflow = seed();
    await call(itflow, tool('itflow_create_ticket'), { client_id: 2, ticket_subject: 'New' });
    await call(itflow, tool('itflow_resolve_ticket'), { ticket_id: 55 });
    await call(itflow, tool('itflow_delete_ticket'), { ticket_id: 56 });
    await call(itflow, tool('itflow_resolve_ticket'), { ticket_id: 57 });
    await call(itflow, tool('itflow_reopen_ticket'), { ticket_id: 57 });
    expect(itflow.changes()).toEqual(['tickets/55', 'tickets/56', 'tickets/new']);
  });

  it('refuses to complete a task twice', async () => {
    const itflow = createMockItflow({
      tickets: [{ ticket_id: 1 }],
      tasks: [{ task_id: 1, ticket_id: 1, task_completed_at: null }],
    });
    const complete = tool('itflow_complete_ticket_task');
    await call(itflow, complete, { task_id: 1 });
    await expect(call(itflow, complete, { task_id: 1 })).rejects.toThrow(/already/);
  });

  it('treats making an Internal Note readable by the Client as an External Action', async () => {
    const itflow = seed();
    const note = await call(itflow, tool('itflow_add_ticket_internal_note'), {
      ticket_id: 55,
      ticket_reply: 'x',
    });
    // Asks the endpoint, because no tool can make this request.
    await clientFor(itflow).mutate('ticket_replies/update.php', {
      ticket_reply_id: note.insert_id,
      ticket_reply_type: 'Public',
    });
    expect(itflow.requests.map((r) => r.effect)).toEqual(['write', 'external']);
  });

  it('treats changing what a Public Reply says, but not its time worked, as an External Action', async () => {
    const itflow = createMockItflow({
      tickets: [{ ticket_id: 1 }],
      ticket_replies: [{ ticket_reply_id: 1, ticket_id: 1, ticket_reply: 'x', ticket_reply_type: 'Public' }],
    });
    const updateEffects = () =>
      itflow.requests.filter((r) => r.method === 'POST').map((r) => r.effect);

    await call(itflow, tool('itflow_update_ticket_public_reply'), {
      ticket_reply_id: 1,
      ticket_reply: 'y',
    });
    await call(itflow, tool('itflow_update_ticket_reply'), {
      ticket_reply_id: 1,
      ticket_reply_time_worked: '00:15:00',
    });
    expect(updateEffects()).toEqual(['external', 'write']);

    // The Client can no longer read it, so new text sent along is internal.
    await call(itflow, tool('itflow_update_ticket_reply'), {
      ticket_reply_id: 1,
      ticket_reply: 'z',
      ticket_reply_type: 'Internal',
    });
    expect(updateEffects()).toEqual(['external', 'write', 'write']);
  });
});

/** The smallest input a tool's schema accepts. */
function sampleArgs(definition: ToolDefinition): Record<string, unknown> {
  type Schema = { type?: string; enum?: unknown[]; format?: string; pattern?: string; items?: Schema; anyOf?: Schema[]; properties?: Record<string, Schema>; required?: string[] };
  const sample = (schema: Schema): unknown => {
    if (schema.enum) return schema.enum[0];
    if (schema.anyOf) return sample(schema.anyOf[0]!);
    if (schema.format === 'email') return 'a@example.com';
    if (schema.type === 'array') return [sample(schema.items ?? {})];
    if (schema.type === 'object') {
      return Object.fromEntries((schema.required ?? []).map((k) => [k, sample(schema.properties![k]!)]));
    }
    if (schema.type === 'integer' || schema.type === 'number') return 1;
    if (schema.type === 'boolean') return true;
    return schema.pattern?.includes('\\d{4}') ? '2026-12-29' : 'a';
  };
  return sample(z.toJSONSchema(z.object(definition.inputSchema)) as Schema) as Record<string, unknown>;
}

describe('effect recorded for each request', () => {
  /** Input that some tools need beyond what their schema requires. */
  const extra: Record<string, object> = {
    itflow_send_contract_for_signature: { contact_id: 1 },
  };

  it.each(TOOLS.map((t) => [t.name, t] as const))('matches the safety tier of %s', async (_name, t) => {
    // Every table holds record 1 of Client 1. Clients can read the reply, and the article unless
    // it is archived.
    const itflow = createMockItflow(
      {
        contacts: [{ contact_id: 1, contact_client_id: 1, contact_email: 'a@example.com' }],
        ticket_replies: [{ ticket_reply_id: 1, ticket_reply_type: 'Public' }],
        kb_articles: [
          {
            kb_article_id: 1,
            kb_article_visibility: 'public',
            kb_article_published_at: '2026-01-01',
            kb_article_archived_at: t.name.includes('unarchive') ? '2026-01-02' : null,
          },
        ],
      },
      { fallbackRecord: true },
    );
    await call(itflow, t, { ...sampleArgs(t), ...extra[t.name] }).catch(() => undefined);

    const effects = new Set(itflow.requests.map((r) => r.effect));
    expect(effects.has('external')).toBe(t.tier === 'external');
    expect(effects.has('delete')).toBe(t.tier === 'destructive');
    if (t.tier === 'read') expect([...effects].filter((e) => e !== 'read')).toEqual([]);
  });
});
