import { describe, expect, it } from 'vitest';
import { ItflowClient } from '../../src/client.js';
import { clientsModuleTools } from '../../src/modules/clients/index.js';
import { createMockFetch } from '../helpers/mock-fetch.js';

function findTool(name: string) {
  const tool = clientsModuleTools.find((t) => t.name === name);
  if (!tool) throw new Error(`Missing tool ${name}`);
  return tool;
}

describe('clients module tools', () => {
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
      { client, safety: { readOnly: false, allowExternalActions: false, allowDestructive: false } },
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
      { client, safety: { readOnly: false, allowExternalActions: false, allowDestructive: false } },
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
    };

    await findTool('itflow_create_vendor').handler({ vendor_name: 'Cloudflare' }, ctx);
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/vendors/create.php');
    expect(requests[0]!.body).toEqual({ vendor_name: 'Cloudflare', client_id: 0 });

    await findTool('itflow_archive_location').handler({ client_id: 5, location_id: 2 }, ctx);
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/locations/archive.php');
    expect(requests[1]!.body).toEqual({ client_id: 5, location_id: 2 });
  });
});
