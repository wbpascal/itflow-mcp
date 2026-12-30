import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ItflowClient } from '../../src/client.js';
import { docsModuleTools } from '../../src/modules/docs/index.js';
import { createMockFetch } from '../helpers/mock-fetch.js';

function findTool(name: string) {
  const tool = docsModuleTools.find((t) => t.name === name);
  if (!tool) throw new Error(`Missing tool ${name}`);
  return tool;
}

function makeCtx(client: ItflowClient) {
  return {
    client,
    safety: { readOnly: false, allowExternalActions: false, allowDestructive: true },
    fileReadExtensions: [],
  };
}

type Responder = Parameters<typeof createMockFetch>[0];

function setup(responder: Responder = () => ({ body: { success: 'True', count: 1 } })) {
  const { fetchImpl, requests } = createMockFetch(responder);
  const client = new ItflowClient({ baseUrl: 'https://itflow.example.com', apiKey: 'k', fetchImpl });
  const ctx = makeCtx(client);
  return {
    requests,
    call: (name: string, args: Record<string, unknown>) => findTool(name).handler(args, ctx),
  };
}

function accepts(name: string, args: Record<string, unknown>) {
  return z.object(findTool(name).inputSchema).safeParse(args).success;
}

const created = (extra: Record<string, unknown> = {}) => ({
  body: { ...extra, success: 'True', count: '1', data: [{ insert_id: 7 }] },
});

describe('docs module tools', () => {
  it('excludes Credential Vault tools and enforces unique names, module tag, and tier invariants', () => {
    const names = new Set<string>();
    for (const tool of docsModuleTools) {
      expect(tool.module).toBe('docs');
      expect(names.has(tool.name)).toBe(false);
      names.add(tool.name);
      expect(tool.name).not.toMatch(/credential|login|password/i);

      if (tool.name.startsWith('itflow_list_') || tool.name.startsWith('itflow_get_')) {
        expect(tool.tier).toBe('read');
      } else if (tool.name.startsWith('itflow_delete_')) {
        expect(tool.tier).toBe('destructive');
      } else if (tool.name === 'itflow_read_file_content') {
        expect(tool.tier).toBe('read');
      } else if (/^itflow_(publish|unarchive_published)_kb_article$/.test(tool.name)) {
        expect(tool.tier).toBe('external');
      } else {
        expect(tool.tier).toBe('write');
      }
    }
    expect(docsModuleTools.length).toBe(103);
  });

  it('routes asset reads, creates (with specs/contacts), updates, and lifecycle endpoints', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('read.php')) {
        return {
          body: {
            success: 'True',
            count: 1,
            data: [{ asset_id: '42', asset_name: 'fw-01', asset_serial: 'SN123' }],
          },
        };
      }
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return {
          body: {
            success: 'True',
            count: '1',
            asset_specs_not_kept: ['unknown_spec'],
            data: [{ insert_id: 42 }],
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
    const ctx = makeCtx(client);

    const listed = await findTool('itflow_list_assets').handler(
      { client_id: 5, asset_serial: 'SN123', limit: 10, offset: 0 },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/assets/read.php');
    expect(requests[0]!.parsedUrl.searchParams.get('client_id')).toBe('5');
    expect(requests[0]!.parsedUrl.searchParams.get('asset_serial')).toBe('SN123');
    expect(listed.items).toHaveLength(1);

    const created = await findTool('itflow_create_asset').handler(
      {
        client_id: 5,
        asset_name: 'fw-01',
        asset_type: 'Firewall',
        asset_ip: '10.0.0.1',
        asset_contact_ids: [3, 4],
        asset_specs: { ports: 8, unknown_spec: 'x' },
      },
      ctx,
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/assets/create.php');
    expect(requests[1]!.body).toEqual({
      client_id: 5,
      asset_name: 'fw-01',
      asset_type: 'Firewall',
      asset_ip: '10.0.0.1',
      asset_contact_ids: [3, 4],
      asset_specs: { ports: 8, unknown_spec: 'x' },
    });
    expect(created).toEqual({ insert_id: 42, asset_specs_not_kept: ['unknown_spec'] });

    await findTool('itflow_update_asset').handler(
      { client_id: 5, asset_id: 42, asset_uri_2: 'https://ilo.example.com' },
      ctx,
    );
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/assets/update.php');
    expect(requests[2]!.body).toEqual({
      client_id: 5,
      asset_id: 42,
      asset_uri_2: 'https://ilo.example.com',
    });

    await findTool('itflow_archive_asset').handler({ client_id: 5, asset_id: 42 }, ctx);
    await findTool('itflow_unarchive_asset').handler({ client_id: 5, asset_id: 42 }, ctx);
    await findTool('itflow_delete_asset').handler({ client_id: 5, asset_id: 42 }, ctx);
    expect(requests[3]!.parsedUrl.pathname).toBe('/api/v1/assets/archive.php');
    expect(requests[4]!.parsedUrl.pathname).toBe('/api/v1/assets/unarchive.php');
    expect(requests[5]!.parsedUrl.pathname).toBe('/api/v1/assets/delete.php');
  });

  it('handles software creation, renewal, seat assignment, and input validation', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 11 }] } };
      }
      if (req.parsedUrl.pathname.endsWith('renew.php')) {
        return { body: { success: 'True', count: 1, software_expire: '2028-06-30' } };
      }
      if (req.parsedUrl.pathname.endsWith('seats.php')) {
        return {
          body: {
            success: 'True',
            count: 1,
            added: ['Alice'],
            removed: ['Bob'],
            warning: '',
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
    const ctx = makeCtx(client);

    await findTool('itflow_create_software').handler(
      {
        client_id: 5,
        software_name: 'Microsoft 365',
        software_seats: 25,
        software_favorite: true,
        software_keys: ['KEY-1', 'KEY-2'],
      },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/software/create.php');
    expect(requests[0]!.body).toEqual({
      client_id: 5,
      software_name: 'Microsoft 365',
      software_seats: 25,
      software_favorite: 1,
      software_keys: 'KEY-1\nKEY-2',
    });

    await expect(
      findTool('itflow_renew_software').handler({ software_id: 11 }, ctx),
    ).rejects.toThrow(/renew_term|renew_date/);

    const renewed = await findTool('itflow_renew_software').handler(
      { software_id: 11, renew_term: '1y', purchase_reference: 'PO-99' },
      ctx,
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/software/renew.php');
    expect(requests[1]!.body).toEqual({
      software_id: 11,
      renew_term: '1y',
      purchase_reference: 'PO-99',
    });
    expect(renewed).toEqual({ count: 1, software_expire: '2028-06-30' });

    await expect(
      findTool('itflow_set_software_seats').handler({ software_id: 11 }, ctx),
    ).rejects.toThrow(/asset_ids|contact_ids/);

    const seats = await findTool('itflow_set_software_seats').handler(
      { software_id: 11, client_id: 5, asset_ids: [1, 2], contact_ids: [8] },
      ctx,
    );
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/software/seats.php');
    expect(requests[2]!.body).toEqual({
      software_id: 11,
      client_id: 5,
      asset_ids: [1, 2],
      contact_ids: [8],
    });
    expect(seats).toEqual({ count: 1, added: ['Alice'], removed: ['Bob'], warning: '' });
  });

  it('maps domain, certificate, and network tools to their ITFlow endpoints', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 7 }] } };
      }
      return { body: { success: 'True', count: 1 } };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });
    const ctx = makeCtx(client);

    await findTool('itflow_create_domain').handler(
      {
        client_id: 5,
        domain_name: 'example.com',
        domain_auto_renew: true,
        domain_registrar: 2,
      },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/domains/create.php');
    expect(requests[0]!.body).toEqual({
      client_id: 5,
      domain_name: 'example.com',
      domain_auto_renew: 1,
      domain_registrar: 2,
    });

    await expect(
      findTool('itflow_create_certificate').handler({ client_id: 5 }, ctx),
    ).rejects.toThrow(/certificate_name|certificate_domain|certificate_public_key/);

    await findTool('itflow_create_certificate').handler(
      {
        client_id: 5,
        certificate_domain: 'portal.example.com:8443',
        certificate_favorite: false,
        certificate_domain_ids: [7],
      },
      ctx,
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/certificates/create.php');
    expect(requests[1]!.body).toEqual({
      client_id: 5,
      certificate_domain: 'portal.example.com:8443',
      certificate_favorite: 0,
      certificate_domain_ids: [7],
    });

    await findTool('itflow_create_network').handler(
      {
        client_id: 5,
        network_name: 'Corp LAN',
        network: '10.10.0.0/24',
        network_vlan: 10,
        network_gateway: '10.10.0.1',
      },
      ctx,
    );
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/networks/create.php');
    expect(requests[2]!.body).toEqual({
      client_id: 5,
      network_name: 'Corp LAN',
      network: '10.10.0.0/24',
      network_vlan: 10,
      network_gateway: '10.10.0.1',
    });
  });

  it('omits review_due when false on list_services and validates document creation content', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('read.php')) {
        return { body: { success: 'True', count: 0, data: [] } };
      }
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 99 }] } };
      }
      return { body: { success: 'True', count: 1 } };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });
    const ctx = makeCtx(client);

    // review_due: false MUST omit the query parameter because ITFlow checks isset($_GET['review_due'])
    await findTool('itflow_list_services').handler(
      { client_id: 5, review_due: false, archived: true },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/services/read.php');
    expect(requests[0]!.parsedUrl.searchParams.has('review_due')).toBe(false);
    expect(requests[0]!.parsedUrl.searchParams.get('archived')).toBe('1');

    await findTool('itflow_list_services').handler({ review_due: true }, ctx);
    expect(requests[1]!.parsedUrl.searchParams.get('review_due')).toBe('1');

    await findTool('itflow_create_service').handler(
      {
        client_id: 5,
        service_name: 'Microsoft 365 Email',
        service_importance: 'High',
        service_review_interval: 6,
      },
      ctx,
    );
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/services/create.php');
    expect(requests[2]!.body).toEqual({
      client_id: 5,
      service_name: 'Microsoft 365 Email',
      service_importance: 'High',
      service_review_interval: 6,
    });

    await expect(
      findTool('itflow_create_document').handler(
        { client_id: 5, document_name: 'Empty Doc', document_markdown: '   ' },
        ctx,
      ),
    ).rejects.toThrow(/document_markdown|document_content/);

    await findTool('itflow_create_document').handler(
      {
        client_id: 5,
        document_name: 'Runbook',
        document_markdown: '# Runbook\nRestart service.',
        document_folder_id: 2,
      },
      ctx,
    );
    expect(requests[3]!.parsedUrl.pathname).toBe('/api/v1/documents/create.php');
    expect(requests[3]!.body).toEqual({
      client_id: 5,
      document_name: 'Runbook',
      document_markdown: '# Runbook\nRestart service.',
      document_folder_id: 2,
    });

    await findTool('itflow_update_document').handler(
      {
        client_id: 5,
        document_id: 99,
        document_content: '<p>Updated HTML</p>',
      },
      ctx,
    );
    expect(requests[4]!.parsedUrl.pathname).toBe('/api/v1/documents/update.php');
    expect(requests[4]!.body).toEqual({
      client_id: 5,
      document_id: 99,
      document_content: '<p>Updated HTML</p>',
    });
  });
});

describe('asset note tools', () => {
  it('lists by asset_id with paging and gets by asset_note_id', async () => {
    const { requests, call } = setup(() => ({
      body: { success: 'True', count: 1, data: [{ asset_note_id: '3', asset_note: 'Swapped PSU' }] },
    }));

    await call('itflow_list_asset_notes', { asset_id: 42, client_id: 5, limit: 1, offset: 2 });
    expect(requests[0]!.method).toBe('GET');
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/asset_notes/read.php');
    expect(Object.fromEntries(requests[0]!.parsedUrl.searchParams)).toEqual({
      asset_id: '42',
      client_id: '5',
      limit: '1',
      offset: '2',
    });

    const got = await call('itflow_get_asset_note', { asset_note_id: 3 });
    expect(Object.fromEntries(requests[1]!.parsedUrl.searchParams)).toEqual({ asset_note_id: '3' });
    expect(got).toEqual({ item: { asset_note_id: '3', asset_note: 'Swapped PSU' } });
  });

  it('creates a note and routes its lifecycle endpoints', async () => {
    const { requests, call } = setup((req) =>
      req.parsedUrl.pathname.endsWith('create.php')
        ? created()
        : { body: { success: 'True', count: 1 } },
    );

    const note = { asset_id: 42, asset_note_type: 'Repair', asset_note: 'Swapped PSU' };
    expect(await call('itflow_create_asset_note', { client_id: 5, ...note })).toEqual({
      insert_id: 7,
    });
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/asset_notes/create.php');
    expect(requests[0]!.body).toEqual({ client_id: 5, ...note });

    for (const op of ['archive', 'unarchive', 'delete']) {
      await call(`itflow_${op}_asset_note`, { client_id: 5, asset_note_id: 7 });
      const last = requests.at(-1)!;
      expect(last.method).toBe('POST');
      expect(last.parsedUrl.pathname).toBe(`/api/v1/asset_notes/${op}.php`);
      expect(last.body).toEqual({ client_id: 5, asset_note_id: 7 });
    }
  });

  it('requires a parent Asset to list, and a type and text to create', () => {
    expect(accepts('itflow_list_asset_notes', { client_id: 5 })).toBe(false);
    const note = { asset_id: 42, asset_note_type: 'Repair', asset_note: 'x' };
    expect(accepts('itflow_create_asset_note', note)).toBe(true);
    expect(accepts('itflow_create_asset_note', { ...note, asset_note: '  ' })).toBe(false);
    expect(accepts('itflow_create_asset_note', { ...note, asset_note_type: undefined })).toBe(false);
  });
});

describe('network IP tools', () => {
  it('lists by network_id with paging and gets by ip_id', async () => {
    const { requests, call } = setup(() => ({
      body: { success: 'True', count: 1, data: [{ ip_id: '9', ip_address: '10.0.0.9' }] },
    }));

    await call('itflow_list_network_ips', { network_id: 4, client_id: 5, limit: 100, offset: 100 });
    expect(requests[0]!.method).toBe('GET');
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/network_ips/read.php');
    expect(Object.fromEntries(requests[0]!.parsedUrl.searchParams)).toEqual({
      network_id: '4',
      client_id: '5',
      limit: '100',
      offset: '100',
    });

    await call('itflow_get_network_ip', { ip_id: 9 });
    expect(Object.fromEntries(requests[1]!.parsedUrl.searchParams)).toEqual({ ip_id: '9' });
    expect(accepts('itflow_list_network_ips', { client_id: 5 })).toBe(false);
  });

  it('documents a run of addresses and passes added and skipped through', async () => {
    const { requests, call } = setup(() => created({ added: 9, skipped: 2 }));
    const run = {
      client_id: 5,
      network_id: 4,
      ip_address: '10.0.0.10',
      ip_range_end: '10.0.0.20',
      ip_type: 'Reserved',
      ip_description: 'Printers',
    };
    expect(await call('itflow_create_network_ip', run)).toEqual({
      insert_id: 7,
      added: 9,
      skipped: 2,
    });
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/network_ips/create.php');
    expect(requests[0]!.body).toEqual(run);
  });

  it('refuses a Reservation without a MAC or as a range before calling ITFlow', async () => {
    const { requests, call } = setup(() => created({ added: 1, skipped: 0 }));
    const reservation = { network_id: 4, ip_address: '10.0.0.10', ip_type: 'Reservation' };
    const ip_mac = '00:1A:2B:3C:4D:5E';

    await expect(call('itflow_create_network_ip', reservation)).rejects.toThrow(/ip_mac/);
    await expect(
      call('itflow_create_network_ip', { ...reservation, ip_mac, ip_range_end: '10.0.0.20' }),
    ).rejects.toThrow(/ip_range_end/);
    expect(requests).toHaveLength(0);

    await call('itflow_create_network_ip', { ...reservation, ip_mac });
    expect(requests[0]!.body).toEqual({ ...reservation, ip_mac });
  });

  it('updates only sent fields, keeps clearing values, and deletes by ip_id', async () => {
    const { requests, call } = setup();
    await call('itflow_update_network_ip', { ip_id: 9, ip_mac: '', ip_hostname: 'nas' });
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/network_ips/update.php');
    expect(requests[0]!.body).toEqual({ ip_id: 9, ip_mac: '', ip_hostname: 'nas' });

    await call('itflow_delete_network_ip', { client_id: 5, ip_id: 9 });
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/network_ips/delete.php');
    expect(requests[1]!.body).toEqual({ client_id: 5, ip_id: 9 });

    expect(accepts('itflow_update_network_ip', { ip_id: 9, ip_type: 'Virtual' })).toBe(true);
    expect(accepts('itflow_update_network_ip', { ip_id: 9, ip_type: 'DHCP' })).toBe(false);
    expect(accepts('itflow_update_network_ip', { ip_id: 9, ip_address: '' })).toBe(false);
  });
});

describe('asset interface tools', () => {
  it('never reports has_more, because ITFlow returns every interface at once', async () => {
    const data = Array.from({ length: 52 }, (_, i) => ({ interface_id: String(i + 1) }));
    const { requests, call } = setup(() => ({ body: { success: 'True', count: 52, data } }));

    const listed = await call('itflow_list_asset_interfaces', { asset_id: 42, client_id: 5 });
    expect(requests[0]!.method).toBe('GET');
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/asset_interfaces/read.php');
    expect(requests[0]!.parsedUrl.searchParams.get('asset_id')).toBe('42');
    expect(requests[0]!.parsedUrl.searchParams.get('client_id')).toBe('5');
    expect(listed).toEqual({ count: 52, limit: 52, offset: 0, has_more: false, items: data });

    const shape = findTool('itflow_list_asset_interfaces').inputSchema;
    expect(Object.keys(shape).sort()).toEqual(['asset_id', 'client_id']);
    expect(accepts('itflow_list_asset_interfaces', { client_id: 5 })).toBe(false);
  });

  it('gets one interface with its connection', async () => {
    const item = { interface_id: '8', connected_to: { interface_id: 12, asset_id: 43 } };
    const { requests, call } = setup(() => ({ body: { success: 'True', count: 1, data: [item] } }));
    expect(await call('itflow_get_asset_interface', { interface_id: 8 })).toEqual({ item });
    expect(Object.fromEntries(requests[0]!.parsedUrl.searchParams)).toEqual({ interface_id: '8' });
  });

  it('creates and updates with warnings passed through, and unplugs with 0', async () => {
    const warnings = ['10.0.0.9 is also on nas-01 eth0'];
    const { requests, call } = setup((req) =>
      req.parsedUrl.pathname.endsWith('create.php')
        ? created({ warnings })
        : { body: { success: 'True', count: 1, warnings } },
    );

    const fields = {
      client_id: 5,
      asset_id: 42,
      interface_name: 'eth0',
      interface_ip: '10.0.0.9',
      interface_network_id: 4,
      connected_to: 12,
    };
    expect(
      await call('itflow_create_asset_interface', { ...fields, interface_primary: true }),
    ).toEqual({ insert_id: 7, warnings });
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/asset_interfaces/create.php');
    expect(requests[0]!.body).toEqual({ ...fields, interface_primary: 1 });

    const update = { interface_id: 7, interface_ip: '', interface_network_id: 0, connected_to: 0 };
    expect(accepts('itflow_update_asset_interface', update)).toBe(true);
    expect(await call('itflow_update_asset_interface', update)).toEqual({ count: 1, warnings });
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/asset_interfaces/update.php');
    expect(requests[1]!.body).toEqual(update);

    await call('itflow_delete_asset_interface', { client_id: 5, interface_id: 7 });
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/asset_interfaces/delete.php');
    expect(requests[2]!.body).toEqual({ client_id: 5, interface_id: 7 });
  });
});

describe('rack tools', () => {
  it('lists racks without a parent ID and gets one with its units', async () => {
    const rack = { rack_id: '2', rack_name: 'R1', units: [{ unit_id: 11, unit_start_number: 1 }] };
    const { requests, call } = setup(() => ({ body: { success: 'True', count: 1, data: [rack] } }));

    await call('itflow_list_racks', {});
    expect(requests[0]!.method).toBe('GET');
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/racks/read.php');
    // read.php checks isset($_GET['rack_id']), so a list must not send it at all
    expect(Object.fromEntries(requests[0]!.parsedUrl.searchParams)).toEqual({
      limit: '50',
      offset: '0',
    });

    expect(await call('itflow_get_rack', { rack_id: 2, client_id: 5 })).toEqual({ item: rack });
    expect(Object.fromEntries(requests[1]!.parsedUrl.searchParams)).toEqual({
      rack_id: '2',
      client_id: '5',
    });
  });

  it('creates and updates racks and routes their lifecycle endpoints', async () => {
    const { requests, call } = setup((req) =>
      req.parsedUrl.pathname.endsWith('create.php')
        ? created()
        : { body: { success: 'True', count: 1 } },
    );
    const rack = { client_id: 5, rack_name: 'R1', rack_type: 'Other', rack_units: 42 };

    await call('itflow_create_rack', { ...rack, rack_units_descending: true });
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/racks/create.php');
    expect(requests[0]!.body).toEqual({ ...rack, rack_units_descending: 1 });

    await call('itflow_update_rack', {
      rack_id: 2,
      rack_units_descending: false,
      rack_power_capacity: 0,
      rack_location_id: 0,
      rack_notes: '',
    });
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/racks/update.php');
    expect(requests[1]!.body).toEqual({
      rack_id: 2,
      rack_units_descending: 0,
      rack_power_capacity: 0,
      rack_location_id: 0,
      rack_notes: '',
    });

    for (const op of ['archive', 'unarchive', 'delete']) {
      await call(`itflow_${op}_rack`, { client_id: 5, rack_id: 2 });
      expect(requests.at(-1)!.parsedUrl.pathname).toBe(`/api/v1/racks/${op}.php`);
      expect(requests.at(-1)!.body).toEqual({ client_id: 5, rack_id: 2 });
    }

    expect(accepts('itflow_create_rack', rack)).toBe(true);
    expect(accepts('itflow_create_rack', { ...rack, rack_units: 71 })).toBe(false);
    expect(accepts('itflow_create_rack', { ...rack, client_id: undefined })).toBe(false);
    expect(accepts('itflow_create_rack', { ...rack, rack_type: undefined })).toBe(false);
    expect(accepts('itflow_update_rack', { rack_id: 2, rack_type: '' })).toBe(false);
  });

  it('mounts an Asset in the rack, or a named item in a holder', async () => {
    const { requests, call } = setup(() => created());

    await call('itflow_create_rack_unit', {
      client_id: 5,
      rack_id: 2,
      asset_id: 42,
      unit_start_number: 10,
      unit_height: 2,
      unit_full_depth: true,
    });
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/rack_units/create.php');
    expect(requests[0]!.body).toEqual({
      client_id: 5,
      rack_id: 2,
      asset_id: 42,
      unit_start_number: 10,
      unit_height: 2,
      unit_full_depth: 1,
    });

    const held = { rack_id: 2, unit_device: 'Mini PC', unit_parent_id: 11, unit_position: 1 };
    await call('itflow_create_rack_unit', held);
    expect(requests[1]!.body).toEqual(held);

    await expect(
      call('itflow_create_rack_unit', { rack_id: 2, unit_start_number: 1 }),
    ).rejects.toThrow(/unit_device/);
    await expect(
      call('itflow_create_rack_unit', { rack_id: 2, unit_device: 'Shelf' }),
    ).rejects.toThrow(/unit_start_number/);
    expect(requests).toHaveLength(2);
  });

  it('updates and deletes rack units, and has no rack unit read tool', async () => {
    const { requests, call } = setup();
    const update = { unit_id: 11, unit_parent_id: 0, unit_start_number: 5, unit_power_watts: 0 };
    await call('itflow_update_rack_unit', update);
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/rack_units/update.php');
    expect(requests[0]!.body).toEqual(update);

    await call('itflow_delete_rack_unit', { client_id: 5, unit_id: 11 });
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/rack_units/delete.php');
    expect(requests[1]!.body).toEqual({ client_id: 5, unit_id: 11 });

    expect(accepts('itflow_update_rack_unit', { unit_id: 11, unit_type: 'KVM / Console' })).toBe(true);
    expect(accepts('itflow_update_rack_unit', { unit_id: 11, unit_type: 'Server' })).toBe(false);
    expect(accepts('itflow_update_rack_unit', { unit_id: 11, unit_face: 'both' })).toBe(false);
    expect(accepts('itflow_update_rack_unit', { unit_id: 11, unit_slots: 25 })).toBe(false);
    expect(docsModuleTools.map((t) => t.name)).not.toContain('itflow_list_rack_units');
  });
});

describe('Document bodies', () => {
  const metadata = {
    document_id: 4,
    document_name: 'Runbook',
    document_description: 'Restart steps',
    document_folder_id: '2',
    document_archived_at: null,
  };
  const row = {
    ...metadata,
    document_content: '<h1>Runbook</h1>',
    document_content_raw: 'Runbook',
    document_markdown: '# Runbook',
  };
  const omitted = ['document_content', 'document_content_raw', 'document_markdown'];
  const responder: Responder = () => ({ body: { success: 'True', count: 1, data: [row] } });

  it('are left out of itflow_list_documents, and named', async () => {
    const { call } = setup(responder);
    expect(await call('itflow_list_documents', { limit: 10 })).toEqual({
      count: 1, limit: 10, offset: 0, has_more: false, omitted_fields: omitted, items: [metadata],
    });
  });

  it('are still returned by itflow_get_document, which the list description points to', async () => {
    const { call } = setup(responder);
    expect(await call('itflow_get_document', { document_id: 4 })).toEqual({ item: row });
    const { description } = findTool('itflow_list_documents');
    for (const field of omitted) expect(description).toContain(field);
    expect(description).toContain('itflow_get_document');
  });
});
