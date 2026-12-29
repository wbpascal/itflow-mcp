import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ItflowClient } from '../../src/client.js';
import { supportModuleTools } from '../../src/modules/support/index.js';
import { createMockFetch } from '../helpers/mock-fetch.js';

function findTool(name: string) {
  const tool = supportModuleTools.find((t) => t.name === name);
  if (!tool) throw new Error(`Missing tool ${name}`);
  return tool;
}

describe('support module tools', () => {
  const ctxFor = (client: ItflowClient) => ({
    client,
    safety: { readOnly: false, allowExternalActions: true, allowDestructive: true },
    fileReadExtensions: [],
  });

  it('keeps itflow_create_ticket free of external customer notifications', async () => {
    const { fetchImpl, requests } = createMockFetch(() => ({
      body: {
        success: 'True',
        count: '1',
        ticket_reference: 'TCK-101',
        data: [{ insert_id: 101 }],
      },
    }));
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    await findTool('itflow_create_ticket').handler(
      { client_id: 3, ticket_subject: 'VPN down', ticket_priority: 'High' },
      ctxFor(client),
    );
    expect(requests[0]!.body).toMatchObject({
      client_id: 3,
      ticket_subject: 'VPN down',
      ticket_priority: 'High',
      ticket_notify: 0,
    });

    await findTool('itflow_create_ticket').handler(
      { client_id: 3, ticket_subject: 'Alert', ticket_notify: 'agents' },
      ctxFor(client),
    );
    expect(requests[1]!.body).toMatchObject({
      ticket_notify: 'agents',
    });
  });

  it('structurally splits internal notes (Tier 1) from public replies (Tier 2)', async () => {
    const { fetchImpl, requests } = createMockFetch(() => ({
      body: { success: 'True', count: '1', data: [{ insert_id: 77 }] },
    }));
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const internalTool = findTool('itflow_add_ticket_internal_note');
    const publicTool = findTool('itflow_send_ticket_public_reply');

    expect(internalTool.tier).toBe('write');
    expect(publicTool.tier).toBe('external');

    await internalTool.handler(
      { ticket_id: 10, client_id: 3, ticket_reply: 'Checked logs' },
      ctxFor(client),
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/ticket_replies/create.php');
    expect(requests[0]!.body).toEqual({
      ticket_id: 10,
      client_id: 3,
      ticket_reply: 'Checked logs',
      ticket_reply_type: 'Internal',
    });

    await publicTool.handler(
      { ticket_id: 10, client_id: 3, ticket_reply: 'Issue fixed!', ticket_status: 4 },
      ctxFor(client),
    );
    expect(requests[1]!.body).toEqual({
      ticket_id: 10,
      client_id: 3,
      ticket_reply: 'Issue fixed!',
      ticket_reply_type: 'Public',
      ticket_status: 4,
    });
  });

  it.each([50, 73])('never reports has_more for a full list of %i CCs', async (length) => {
    const { fetchImpl } = createMockFetch(() => ({
      body: {
        success: 'True',
        count: length,
        data: Array.from({ length }, (_, i) => ({ ticket_cc_id: i + 1 })),
      },
    }));
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });
    const result = await findTool('itflow_list_ticket_ccs').handler(
      { ticket_id: 10 },
      ctxFor(client),
    );
    expect(result).toMatchObject({ count: length, limit: length, offset: 0, has_more: false });
    expect(result.items).toHaveLength(length);
  });

  it('enforces CC notification separation and remove_ticket_cc argument requirements', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return {
          body: {
            success: 'True',
            count: '1',
            added: [{ ticket_cc_id: 5, ticket_cc_email: 'cc@example.com', ticket_cc_vendor: 0 }],
            notified: 0,
            data: [{ insert_id: 5 }],
          },
        };
      }
      return { body: { success: 'True', count: 1 } };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const silentCc = findTool('itflow_add_ticket_cc');
    const notifyCc = findTool('itflow_add_ticket_cc_and_notify');
    expect(silentCc.tier).toBe('write');
    expect(notifyCc.tier).toBe('external');

    await silentCc.handler(
      { ticket_id: 10, ticket_cc_email: 'cc@example.com' },
      ctxFor(client),
    );
    expect(requests[0]!.body).toMatchObject({ ticket_cc_notify: 0 });

    await notifyCc.handler(
      { ticket_id: 10, ticket_cc_email: ['cc@example.com'] },
      ctxFor(client),
    );
    expect(requests[1]!.body).toMatchObject({ ticket_cc_notify: 1 });

    await expect(
      findTool('itflow_remove_ticket_cc').handler({}, ctxFor(client)),
    ).rejects.toThrow(/ticket_cc_id/);
  });

  it('routes project lifecycle tools to their exact ITFlow endpoints', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return {
          body: {
            success: 'True',
            count: '1',
            project_reference: 'PRJ-5',
            tickets_raised: 3,
            data: [{ insert_id: 5 }],
          },
        };
      }
      return { body: { success: 'True', count: 1, tickets_raised: 2 } };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const created = await findTool('itflow_create_project').handler(
      { project_name: 'Firewall Refresh', project_template_id: 2, assign_to_manager: true },
      ctxFor(client),
    );
    expect(created).toEqual({ insert_id: 5, project_reference: 'PRJ-5', tickets_raised: 3 });
    expect(requests[0]!.body).toMatchObject({
      project_name: 'Firewall Refresh',
      client_id: 0,
      project_template_id: 2,
      assign_to_manager: 1,
    });

    await findTool('itflow_apply_project_template').handler(
      { project_id: 5, project_template_id: 2 },
      ctxFor(client),
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/projects/apply_template.php');

    await findTool('itflow_complete_project').handler({ project_id: 5 }, ctxFor(client));
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/projects/complete.php');
  });

  it('covers recurring tickets with raise-now external and delete destructive', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      const path = req.parsedUrl.pathname;
      if (path.endsWith('read.php')) {
        return {
          body: { success: 'True', count: 1, data: [{ recurring_ticket_id: 9, tasks: [] }] },
        };
      }
      if (path.endsWith('create.php')) {
        return {
          body: {
            success: 'True',
            count: '1',
            next_date: '2027-01-20',
            data: [{ insert_id: 9 }],
          },
        };
      }
      if (path.endsWith('raise.php')) {
        return {
          body: { success: 'True', count: 1, ticket_id: 101, ticket_reference: 'TCK-101' },
        };
      }
      return { body: { success: 'True', count: 1 } };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.example.com',
      apiKey: 'k',
      fetchImpl,
    });
    const ctx = ctxFor(client);
    const last = () => requests[requests.length - 1]!;

    expect(supportModuleTools.length).toBe(45);
    expect(findTool('itflow_create_recurring_ticket').tier).toBe('write');
    expect(findTool('itflow_raise_recurring_ticket_now').tier).toBe('external');
    expect(findTool('itflow_delete_recurring_ticket').tier).toBe('destructive');

    await findTool('itflow_list_recurring_tickets').handler({ client_id: 3, limit: 10 }, ctx);
    expect(last().parsedUrl.pathname).toBe('/api/v1/recurring_tickets/read.php');
    expect(last().parsedUrl.searchParams.get('client_id')).toBe('3');

    await findTool('itflow_get_recurring_ticket').handler({ recurring_ticket_id: 9 }, ctx);
    expect(last().parsedUrl.searchParams.get('recurring_ticket_id')).toBe('9');

    const beforeInvalid = requests.length;
    await expect(
      findTool('itflow_create_recurring_ticket').handler(
        { client_id: 3, frequency: 'Monthly' },
        ctx,
      ),
    ).rejects.toThrow(/subject/);
    expect(requests.length).toBe(beforeInvalid);

    const created = await findTool('itflow_create_recurring_ticket').handler(
      {
        client_id: 3,
        subject: 'Backup check',
        frequency: 'Monthly',
        start_date: '2027-01-20',
        repeat_on: '3WE',
        billable: false,
        tasks: ['Check logs', { name: 'Test restore', estimate: 30 }],
      },
      ctx,
    );
    expect(created).toEqual({ insert_id: 9, next_date: '2027-01-20' });
    expect(last().parsedUrl.pathname).toBe('/api/v1/recurring_tickets/create.php');
    expect(last().body).toEqual({
      client_id: 3,
      subject: 'Backup check',
      frequency: 'Monthly',
      start_date: '2027-01-20',
      repeat_on: '3WE',
      billable: 0,
      tasks: ['Check logs', { name: 'Test restore', estimate: 30 }],
    });

    // Empty values clear fields; omitted ones must not be sent
    await findTool('itflow_update_recurring_ticket').handler(
      { recurring_ticket_id: 9, repeat_on: '', asset_ids: [], assigned_to: 0 },
      ctx,
    );
    expect(last().parsedUrl.pathname).toBe('/api/v1/recurring_tickets/update.php');
    expect(last().body).toEqual({
      recurring_ticket_id: 9,
      client_id: 0,
      repeat_on: '',
      asset_ids: [],
      assigned_to: 0,
    });

    for (const [status, flag] of [
      ['paused', 0],
      ['active', 1],
    ] as const) {
      await findTool('itflow_set_recurring_ticket_status').handler(
        { recurring_ticket_id: 9, client_id: 3, status },
        ctx,
      );
      expect(last().parsedUrl.pathname).toBe('/api/v1/recurring_tickets/status.php');
      expect(last().body).toEqual({ recurring_ticket_id: 9, client_id: 3, status: flag });
    }

    const raised = await findTool('itflow_raise_recurring_ticket_now').handler(
      { recurring_ticket_id: 9 },
      ctx,
    );
    expect(last().parsedUrl.pathname).toBe('/api/v1/recurring_tickets/raise.php');
    expect(raised).toMatchObject({ ticket_id: 101, ticket_reference: 'TCK-101' });

    await findTool('itflow_delete_recurring_ticket').handler({ recurring_ticket_id: 9 }, ctx);
    expect(last().parsedUrl.pathname).toBe('/api/v1/recurring_tickets/delete.php');
  });

  describe('ticket tasks', () => {
    const setup = (tasks: unknown[] = [{ task_id: 7, approvals: [] }]) => {
      const { fetchImpl, requests } = createMockFetch((req) => {
        const path = req.parsedUrl.pathname;
        if (path.endsWith('read.php')) {
          return { body: { success: 'True', count: tasks.length, data: tasks } };
        }
        if (path.endsWith('create.php')) {
          return { body: { success: 'True', count: '1', data: [{ insert_id: 7 }] } };
        }
        return { body: { success: 'True', count: 1 } };
      });
      const client = new ItflowClient({
        baseUrl: 'https://itflow.example.com',
        apiKey: 'k',
        fetchImpl,
      });
      return { ctx: ctxFor(client), requests };
    };

    it('assigns safety tiers', () => {
      expect(
        Object.fromEntries(
          supportModuleTools
            .filter((t) => /_ticket_tasks?$/.test(t.name))
            .map((t) => [t.name, t.tier]),
        ),
      ).toEqual({
        itflow_list_ticket_tasks: 'read',
        itflow_get_ticket_task: 'read',
        itflow_create_ticket_task: 'write',
        itflow_update_ticket_task: 'write',
        itflow_complete_ticket_task: 'write',
        itflow_reopen_ticket_task: 'write',
        itflow_delete_ticket_task: 'destructive',
      });
    });

    it('reads tasks by ticket_id or task_id', async () => {
      const { ctx, requests } = setup();

      await findTool('itflow_list_ticket_tasks').handler({ ticket_id: 10, client_id: 3 }, ctx);
      expect(requests[0]!.method).toBe('GET');
      expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/tasks/read.php');
      expect(requests[0]!.parsedUrl.searchParams.get('ticket_id')).toBe('10');
      expect(requests[0]!.parsedUrl.searchParams.get('client_id')).toBe('3');

      const got = await findTool('itflow_get_ticket_task').handler({ task_id: 7 }, ctx);
      expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/tasks/read.php');
      expect(Object.fromEntries(requests[1]!.parsedUrl.searchParams)).toEqual({ task_id: '7' });
      expect(got).toEqual({ item: { task_id: 7, approvals: [] } });
    });

    it.each([50, 73])('never reports has_more for a full list of %i tasks', async (length) => {
      const { ctx } = setup(Array.from({ length }, (_, i) => ({ task_id: i + 1 })));
      const result = await findTool('itflow_list_ticket_tasks').handler({ ticket_id: 10 }, ctx);
      expect(result).toMatchObject({ count: length, limit: length, offset: 0, has_more: false });
      expect(result.items).toHaveLength(length);
    });

    it('sends exact write bodies', async () => {
      const { ctx, requests } = setup();
      const cases = [
        [
          'itflow_create_ticket_task',
          { ticket_id: 10, client_id: 3, task_name: 'Swap disk', task_completion_estimate: 30 },
          'create.php',
          { ticket_id: 10, client_id: 3, task_name: 'Swap disk', task_completion_estimate: 30 },
        ],
        [
          'itflow_update_ticket_task',
          { task_id: 7, task_order: 0, task_completion_estimate: 0 },
          'update.php',
          { task_id: 7, task_order: 0, task_completion_estimate: 0 },
        ],
        [
          'itflow_complete_ticket_task',
          { task_id: 7 },
          'complete.php',
          { task_id: 7, completed: 1 },
        ],
        [
          'itflow_reopen_ticket_task',
          { task_id: 7, client_id: 3 },
          'complete.php',
          { task_id: 7, client_id: 3, completed: 0 },
        ],
        ['itflow_delete_ticket_task', { task_id: 7 }, 'delete.php', { task_id: 7 }],
      ] as const;

      for (const [name, args, file, body] of cases) {
        await findTool(name).handler(args, ctx);
        const last = requests[requests.length - 1]!;
        expect(last.method).toBe('POST');
        expect(last.parsedUrl.pathname).toBe(`/api/v1/tasks/${file}`);
        expect(last.body).toEqual(body);
      }
    });

    it('rejects invalid input before calling ITFlow', async () => {
      const { ctx, requests } = setup();
      await expect(
        findTool('itflow_update_ticket_task').handler({ task_id: 7, client_id: 3 }, ctx),
      ).rejects.toThrow(/at least one/);
      expect(requests).toHaveLength(0);

      const accepts = (name: string, args: unknown) =>
        z.object(findTool(name).inputSchema).safeParse(args).success;
      expect(accepts('itflow_list_ticket_tasks', {})).toBe(false);
      expect(accepts('itflow_create_ticket_task', { ticket_id: 1, task_name: '  ' })).toBe(false);
      expect(
        accepts('itflow_create_ticket_task', { ticket_id: 1, task_name: 'x'.repeat(256) }),
      ).toBe(false);
      expect(
        accepts('itflow_update_ticket_task', { task_id: 1, task_completion_estimate: -1 }),
      ).toBe(false);
      expect(accepts('itflow_update_ticket_task', { task_id: 1, task_name: 'ok' })).toBe(true);
    });
  });
});
