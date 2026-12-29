import { describe, expect, it } from 'vitest';
import { ItflowClient } from '../../src/client.js';
import { opsModuleTools } from '../../src/modules/ops/index.js';
import { createMockFetch } from '../helpers/mock-fetch.js';

function findTool(name: string) {
  const tool = opsModuleTools.find((t) => t.name === name);
  if (!tool) throw new Error(`Missing tool ${name}`);
  return tool;
}

function makeCtx(client: ItflowClient) {
  return {
    client,
    safety: { readOnly: false, allowExternalActions: true, allowDestructive: true },
    fileReadExtensions: [],
  };
}

const EXPECTED_EXTERNAL_TOOLS = new Set([
  'itflow_send_event_invites',
  'itflow_skip_event_occurrence',
]);

describe('ops module tools', () => {
  it('enforces unique tool names, ops module tag, and exact safety tier invariants', () => {
    const names = new Set<string>();
    for (const tool of opsModuleTools) {
      expect(tool.module).toBe('ops');
      expect(names.has(tool.name)).toBe(false);
      names.add(tool.name);
      expect(tool.name).not.toMatch(/credential|login|password/i);

      if (tool.name.startsWith('itflow_list_') || tool.name.startsWith('itflow_get_')) {
        expect(tool.tier).toBe('read');
      } else if (tool.name.startsWith('itflow_delete_')) {
        expect(tool.tier).toBe('destructive');
      } else if (EXPECTED_EXTERNAL_TOOLS.has(tool.name)) {
        expect(tool.tier).toBe('external');
      } else {
        expect(tool.tier).toBe('write');
      }
    }
    expect(opsModuleTools.length).toBe(26);
  });

  it('keeps calendar event create/update silent (send_invites=0) and gates invites/skip as Tier 2', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', invited: 0, data: [{ insert_id: 51 }] } };
      }
      if (req.parsedUrl.pathname.endsWith('send.php')) {
        return { body: { success: 'True', count: 1, emailed: 2 } };
      }
      return { body: { success: 'True', count: 1 } };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });
    const ctx = makeCtx(client);

    await findTool('itflow_create_event').handler(
      {
        event_title: 'Quarterly Review',
        event_calendar_id: 2,
        event_start: '2026-12-22 10:00',
        client_id: 5,
        attendee_contact_ids: [3],
      },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/events/create.php');
    expect(requests[0]!.body).toMatchObject({ send_invites: 0, attendee_contact_ids: [3] });

    await findTool('itflow_update_event').handler(
      { event_id: 51, event_title: 'Q4 Review' },
      ctx,
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/events/update.php');
    expect(requests[1]!.body).toMatchObject({ event_id: 51, send_invites: 0 });

    const emailed = await findTool('itflow_send_event_invites').handler({ event_id: 51 }, ctx);
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/events/send.php');
    expect(emailed).toEqual({ count: 1, emailed: 2 });

    await findTool('itflow_skip_event_occurrence').handler(
      { event_id: 51, date: '2026-12-29' },
      ctx,
    );
    expect(requests[3]!.parsedUrl.pathname).toBe('/api/v1/events/skip.php');
  });

  it('validates trips, tags, categories, roles, and agents (backed by technicians endpoints)', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('tags/update.php')) {
        return {
          body: {
            success: 'True',
            count: 1,
            message: 'Added VIP',
            data: [{ tag_id: 3, tag_name: 'VIP' }],
          },
        };
      }
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 9 }] } };
      }
      return {
        body: {
          success: 'True',
          count: 1,
          data: [{ technician_id: 2, technician_name: 'Alice' }],
        },
      };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });
    const ctx = makeCtx(client);

    // Trips require trip_miles or both odometer readings
    await expect(
      findTool('itflow_create_trip').handler(
        { trip_destination: 'Client HQ', trip_purpose: 'Install' },
        ctx,
      ),
    ).rejects.toThrow(/trip_miles|trip_start_odometer/);

    await findTool('itflow_create_trip').handler(
      {
        trip_destination: 'Client HQ',
        trip_purpose: 'Install',
        trip_miles: 18.5,
        round_trip: true,
        trip_billable: true,
      },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/trips/create.php');
    expect(requests[0]!.body).toMatchObject({ round_trip: 1, trip_billable: 1 });

    // Tags: record_id without kind is rejected; update returns message + items
    await expect(
      findTool('itflow_list_tags').handler({ record_id: 10 }, ctx),
    ).rejects.toThrow(/kind/);

    const updatedTags = await findTool('itflow_update_record_tags').handler(
      { kind: 'client', record_id: 5, tags: ['VIP'], mode: 'add' },
      ctx,
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/tags/update.php');
    expect(updatedTags).toEqual({
      count: 1,
      message: 'Added VIP',
      items: [{ tag_id: 3, tag_name: 'VIP' }],
    });

    // Categories, Roles, Agents
    await findTool('itflow_list_categories').handler({ kind: 'Expense', archived: false }, ctx);
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/categories/read.php');
    expect(requests[2]!.parsedUrl.searchParams.get('kind')).toBe('Expense');

    await findTool('itflow_list_roles').handler({}, ctx);
    expect(requests[3]!.parsedUrl.pathname).toBe('/api/v1/roles/read.php');

    await findTool('itflow_list_agents').handler({}, ctx);
    expect(requests[4]!.parsedUrl.pathname).toBe('/api/v1/technicians/read.php');

    await findTool('itflow_list_agent_time').handler(
      { year: 2026, month: 12, technician_id: 2, client_id: 5 },
      ctx,
    );
    expect(requests[5]!.parsedUrl.pathname).toBe('/api/v1/technicians/time.php');
    expect(requests[5]!.parsedUrl.searchParams.get('year')).toBe('2026');
    expect(requests[5]!.parsedUrl.searchParams.get('month')).toBe('12');
    expect(requests[5]!.parsedUrl.searchParams.get('technician_id')).toBe('2');
  });
});
