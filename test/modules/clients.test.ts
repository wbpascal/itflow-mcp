import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ItflowClient } from '../../src/client.js';
import { clientsModuleTools } from '../../src/modules/clients/index.js';
import { createMockFetch } from '../helpers/mock-fetch.js';

function findTool(name: string) {
  const tool = clientsModuleTools.find((t) => t.name === name);
  if (!tool) throw new Error(`Missing tool ${name}`);
  return tool;
}

function setup() {
  const { fetchImpl, requests } = createMockFetch((req) => {
    const path = req.parsedUrl.pathname;
    if (path.endsWith('read.php')) {
      return { body: { success: 'True', count: 1, data: [{ id: 1 }] } };
    }
    if (path.endsWith('create.php')) {
      return { body: { success: 'True', count: '1', data: [{ insert_id: 12 }] } };
    }
    return { body: { success: 'True', count: 1 } };
  });
  const client = new ItflowClient({
    baseUrl: 'https://itflow.example.com',
    apiKey: 'k',
    fetchImpl,
  });
  const ctx = {
    client,
    safety: { readOnly: false, allowExternalActions: false, allowDestructive: true },
    fileReadExtensions: [],
  };
  return { ctx, requests, last: () => requests[requests.length - 1]! };
}

function accepts(name: string, args: unknown) {
  return z.object(findTool(name).inputSchema).safeParse(args).success;
}

function tiersOf(pattern: RegExp) {
  return Object.fromEntries(
    clientsModuleTools.filter((t) => pattern.test(t.name)).map((t) => [t.name, t.tier]),
  );
}

describe('clients module tools', () => {
  it('exposes the expected number of uniquely named tools', () => {
    expect(clientsModuleTools.length).toBe(42);
    expect(new Set(clientsModuleTools.map((t) => t.name)).size).toBe(clientsModuleTools.length);
  });

  it('maps client creation fields including boolean flags and omits client_id', async () => {
    const { fetchImpl, requests } = createMockFetch(() => ({
      body: { success: 'True', count: '1', contract_id: 9, data: [{ insert_id: 15 }] },
    }));
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const tool = findTool('itflow_create_client');
    const result = await tool.handler(
      {
        client_name: 'Hyperneon',
        client_is_lead: true,
        client_rate: 150,
        client_net_terms: 30,
      },
      { client, safety: { readOnly: false, allowExternalActions: false, allowDestructive: false }, fileReadExtensions: [] },
    );

    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/clients/create.php');
    expect(requests[0]!.body).toEqual({
      client_name: 'Hyperneon',
      client_is_lead: 1,
      client_rate: 150,
      client_net_terms: 30,
    });
    expect(result).toEqual({ insert_id: 15, contract_id: 9 });
  });

  it('maps contact creation with flags and location IDs', async () => {
    const { fetchImpl, requests } = createMockFetch(() => ({
      body: { success: 'True', count: '1', data: [{ insert_id: 33 }] },
    }));
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const tool = findTool('itflow_create_contact');
    await tool.handler(
      {
        client_id: 5,
        contact_name: 'Jane Doe',
        contact_email: 'jane@example.com',
        contact_primary: true,
        contact_technical: true,
        contact_location_ids: [1, 2],
      },
      { client, safety: { readOnly: false, allowExternalActions: false, allowDestructive: false }, fileReadExtensions: [] },
    );

    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/contacts/create.php');
    expect(requests[0]!.body).toEqual({
      client_id: 5,
      contact_name: 'Jane Doe',
      contact_email: 'jane@example.com',
      contact_primary: 1,
      contact_technical: 1,
      contact_location_ids: [1, 2],
    });
  });

  it('defaults vendor client_id to 0 for global vendors and routes location/vendor endpoints accurately', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 10 }] } };
      }
      return { body: { success: 'True', count: 1 } };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });
    const ctx = {
      client,
      safety: { readOnly: false, allowExternalActions: false, allowDestructive: true },
      fileReadExtensions: [],
    };

    await findTool('itflow_create_vendor').handler({ vendor_name: 'Cloudflare' }, ctx);
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/vendors/create.php');
    expect(requests[0]!.body).toEqual({ vendor_name: 'Cloudflare', client_id: 0 });

    await findTool('itflow_archive_location').handler({ client_id: 5, location_id: 2 }, ctx);
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/locations/archive.php');
    expect(requests[1]!.body).toEqual({ client_id: 5, location_id: 2 });
  });

  it('covers contact notes with exact endpoints, bodies, and tiers', async () => {
    const { ctx, last } = setup();

    expect(tiersOf(/_contact_notes?$/)).toEqual({
      itflow_list_contact_notes: 'read',
      itflow_get_contact_note: 'read',
      itflow_create_contact_note: 'write',
      itflow_archive_contact_note: 'write',
      itflow_unarchive_contact_note: 'write',
      itflow_delete_contact_note: 'destructive',
    });

    await findTool('itflow_list_contact_notes').handler(
      { contact_id: 4, client_id: 5, limit: 10, offset: 20 },
      ctx,
    );
    expect(last().method).toBe('GET');
    expect(last().parsedUrl.pathname).toBe('/api/v1/contact_notes/read.php');
    expect(Object.fromEntries(last().parsedUrl.searchParams)).toEqual({
      contact_id: '4',
      client_id: '5',
      limit: '10',
      offset: '20',
    });

    await findTool('itflow_get_contact_note').handler({ contact_note_id: 12 }, ctx);
    expect(last().parsedUrl.pathname).toBe('/api/v1/contact_notes/read.php');
    expect(Object.fromEntries(last().parsedUrl.searchParams)).toEqual({ contact_note_id: '12' });

    const created = await findTool('itflow_create_contact_note').handler(
      { contact_id: 4, contact_note_type: 'Call', contact_note: 'Prefers mornings' },
      ctx,
    );
    expect(created).toEqual({ insert_id: 12 });
    expect(last().method).toBe('POST');
    expect(last().parsedUrl.pathname).toBe('/api/v1/contact_notes/create.php');
    expect(last().body).toEqual({
      contact_id: 4,
      contact_note_type: 'Call',
      contact_note: 'Prefers mornings',
    });

    for (const op of ['archive', 'unarchive', 'delete']) {
      await findTool(`itflow_${op}_contact_note`).handler(
        { contact_note_id: 12, client_id: 5 },
        ctx,
      );
      expect(last().method).toBe('POST');
      expect(last().parsedUrl.pathname).toBe(`/api/v1/contact_notes/${op}.php`);
      expect(last().body).toEqual({ contact_note_id: 12, client_id: 5 });
    }

    expect(accepts('itflow_list_contact_notes', { client_id: 5 })).toBe(false);
    const note = { contact_id: 4, contact_note_type: 'Call', contact_note: 'Hi' };
    expect(accepts('itflow_create_contact_note', note)).toBe(true);
    expect(accepts('itflow_create_contact_note', { ...note, contact_note: ' ' })).toBe(false);
    expect(accepts('itflow_create_contact_note', { ...note, contact_note_type: '' })).toBe(false);
  });

  it('covers vendor contacts with exact endpoints, bodies, and tiers', async () => {
    const { ctx, last } = setup();

    expect(tiersOf(/_vendor_contacts?$/)).toEqual({
      itflow_list_vendor_contacts: 'read',
      itflow_get_vendor_contact: 'read',
      itflow_create_vendor_contact: 'write',
      itflow_update_vendor_contact: 'write',
      itflow_delete_vendor_contact: 'destructive',
    });

    await findTool('itflow_list_vendor_contacts').handler(
      { vendor_id: 8, client_id: 0, limit: 10 },
      ctx,
    );
    expect(last().method).toBe('GET');
    expect(last().parsedUrl.pathname).toBe('/api/v1/vendor_contacts/read.php');
    expect(Object.fromEntries(last().parsedUrl.searchParams)).toEqual({
      vendor_id: '8',
      client_id: '0',
      limit: '10',
      offset: '0',
    });

    await findTool('itflow_get_vendor_contact').handler({ vendor_contact_id: 12 }, ctx);
    expect(last().parsedUrl.pathname).toBe('/api/v1/vendor_contacts/read.php');
    expect(Object.fromEntries(last().parsedUrl.searchParams)).toEqual({ vendor_contact_id: '12' });

    // An omitted client_id must not be sent as 0: ITFlow would refuse a Client's Vendor
    await findTool('itflow_create_vendor_contact').handler(
      { vendor_id: 8, vendor_contact_name: 'Sam Lee', vendor_contact_primary: true },
      ctx,
    );
    expect(last().method).toBe('POST');
    expect(last().parsedUrl.pathname).toBe('/api/v1/vendor_contacts/create.php');
    expect(last().body).toEqual({
      vendor_id: 8,
      vendor_contact_name: 'Sam Lee',
      vendor_contact_primary: 1,
    });

    // Empty strings clear fields; omitted ones must not be sent
    await findTool('itflow_update_vendor_contact').handler(
      { vendor_contact_id: 12, vendor_contact_title: '', vendor_contact_mobile: '5550100' },
      ctx,
    );
    expect(last().parsedUrl.pathname).toBe('/api/v1/vendor_contacts/update.php');
    expect(last().body).toEqual({
      vendor_contact_id: 12,
      vendor_contact_title: '',
      vendor_contact_mobile: '5550100',
    });

    await findTool('itflow_delete_vendor_contact').handler(
      { vendor_contact_id: 12, client_id: 5 },
      ctx,
    );
    expect(last().parsedUrl.pathname).toBe('/api/v1/vendor_contacts/delete.php');
    expect(last().body).toEqual({ vendor_contact_id: 12, client_id: 5 });

    expect(accepts('itflow_list_vendor_contacts', {})).toBe(false);
    expect(accepts('itflow_create_vendor_contact', { vendor_id: 8 })).toBe(false);
    const update = (fields: object) =>
      accepts('itflow_update_vendor_contact', { vendor_contact_id: 12, ...fields });
    expect(update({ vendor_contact_name: '' })).toBe(false);
    expect(update({ vendor_contact_email: '' })).toBe(true);
    expect(update({ vendor_contact_primary: true })).toBe(true);
    // ITFlow silently ignores an attempt to unset the main contact
    expect(update({ vendor_contact_primary: false })).toBe(false);
  });
});
