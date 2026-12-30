import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ItflowClient } from '../src/client.js';
import type { ItflowConfig } from '../src/config.js';
import { createItflowServer } from '../src/server.js';
import { createMockFetch } from './helpers/mock-fetch.js';

function makeConfig(overrides: Partial<ItflowConfig> = {}): ItflowConfig {
  return {
    baseUrl: 'https://itflow.hyperneon.io',
    apiKey: 'test-key',
    modules: ['clients', 'support'],
    corePreset: false,
    safety: {
      readOnly: false,
      allowExternalActions: false,
      allowDestructive: false,
    },
    timeoutMs: 5000,
    fileReadExtensions: ['txt', 'pdf'],
    ...overrides,
  };
}

async function connectTestClient(config: ItflowConfig, fetchImpl?: typeof fetch) {
  const itflowClient = new ItflowClient({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    fetchImpl,
  });

  const created = createItflowServer({ config, client: itflowClient });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  const mcpClient = new Client({ name: 'test-client', version: '0.0.1' });
  await Promise.all([
    created.server.connect(serverTransport),
    mcpClient.connect(clientTransport),
  ]);

  return {
    mcpClient,
    created,
    close: async () => {
      await mcpClient.close();
      await created.server.close();
    },
  };
}

describe('createItflowServer safety tiers and module profiles', () => {
  it('registers Read + Tier 1 writes by default and hides Tier 2/3 tools', async () => {
    const harness = await connectTestClient(makeConfig());
    try {
      const { tools } = await harness.mcpClient.listTools();
      const names = new Set(tools.map((t) => t.name));

      // Read + Tier 1 present
      expect(names.has('itflow_list_clients')).toBe(true);
      expect(names.has('itflow_create_ticket')).toBe(true);
      expect(names.has('itflow_add_ticket_internal_note')).toBe(true);
      expect(names.has('itflow_add_ticket_cc')).toBe(true);

      // Tier 2 External Actions hidden by default
      expect(names.has('itflow_send_ticket_public_reply')).toBe(false);
      expect(names.has('itflow_update_ticket_public_reply')).toBe(false);
      expect(names.has('itflow_add_ticket_cc_and_notify')).toBe(false);

      // Tier 3 Destructive deletes hidden by default
      expect(names.has('itflow_delete_client')).toBe(false);
      expect(names.has('itflow_delete_ticket')).toBe(false);
      expect(names.has('itflow_delete_project')).toBe(false);

      // Verify annotations
      const listClients = tools.find((t) => t.name === 'itflow_list_clients')!;
      expect(listClients.annotations?.readOnlyHint).toBe(true);
      expect(listClients.annotations?.destructiveHint).toBe(false);

      const createTicket = tools.find((t) => t.name === 'itflow_create_ticket')!;
      expect(createTicket.annotations?.readOnlyHint).toBe(false);
      expect(createTicket.annotations?.destructiveHint).toBe(false);
    } finally {
      await harness.close();
    }
  });

  it('exposes only read tools when readOnly is enabled (even if destructive/external flags are true)', async () => {
    const harness = await connectTestClient(
      makeConfig({
        safety: {
          readOnly: true,
          allowExternalActions: true,
          allowDestructive: true,
        },
      }),
    );

    try {
      const { tools } = await harness.mcpClient.listTools();
      expect(tools.length).toBeGreaterThan(0);
      for (const tool of tools) {
        expect(tool.annotations?.readOnlyHint).toBe(true);
      }
      expect(tools.some((t) => t.name === 'itflow_create_client')).toBe(false);
      expect(tools.some((t) => t.name === 'itflow_delete_client')).toBe(false);
      expect(tools.some((t) => t.name === 'itflow_send_ticket_public_reply')).toBe(false);
    } finally {
      await harness.close();
    }
  });

  it('registers External Actions and Destructive deletes when explicitly opted in', async () => {
    const harness = await connectTestClient(
      makeConfig({
        safety: {
          readOnly: false,
          allowExternalActions: true,
          allowDestructive: true,
        },
      }),
    );

    try {
      const { tools } = await harness.mcpClient.listTools();
      const publicReply = tools.find((t) => t.name === 'itflow_send_ticket_public_reply');
      const deleteTicket = tools.find((t) => t.name === 'itflow_delete_ticket');

      expect(publicReply).toBeDefined();
      expect(tools.some((t) => t.name === 'itflow_update_ticket_public_reply')).toBe(true);
      expect(publicReply?.annotations?.openWorldHint).toBe(true);
      expect(publicReply?.annotations?.destructiveHint).toBe(false);

      expect(deleteTicket).toBeDefined();
      expect(deleteTicket?.annotations?.destructiveHint).toBe(true);
    } finally {
      await harness.close();
    }
  });

  it('filters tools by configured modules and returns structuredContent and errors properly', async () => {
    const { fetchImpl } = createMockFetch((req) => {
      if (req.parsedUrl.searchParams.get('client_id') === '404') {
        return {
          body: {
            success: 'False',
            message: 'No resource (for this client and company) with the specified parameter(s).',
          },
        };
      }
      return {
        body: {
          success: 'True',
          count: 1,
          data: [{ client_id: '12', client_name: 'Acme' }],
        },
      };
    });

    const harness = await connectTestClient(makeConfig({ modules: ['clients'] }), fetchImpl);
    try {
      const { tools } = await harness.mcpClient.listTools();
      expect(tools.some((t) => t.name === 'itflow_list_clients')).toBe(true);
      expect(tools.some((t) => t.name === 'itflow_list_tickets')).toBe(false);

      const ok = await harness.mcpClient.callTool({
        name: 'itflow_get_client',
        arguments: { client_id: 12 },
      });
      expect(ok.isError).toBeFalsy();
      expect(ok.structuredContent).toEqual({
        item: { client_id: '12', client_name: 'Acme' },
      });

      const missing = await harness.mcpClient.callTool({
        name: 'itflow_get_client',
        arguments: { client_id: 404 },
      });
      expect(missing.isError).toBe(true);
    } finally {
      await harness.close();
    }
  });

  it('registers docs module tools with safety tier filtering and executes end-to-end calls', async () => {
    const { fetchImpl } = createMockFetch(() => ({
      body: {
        success: 'True',
        count: 1,
        data: [{ asset_id: '7', asset_name: 'srv-01' }],
      },
    }));

    const harness = await connectTestClient(makeConfig({ modules: ['docs'] }), fetchImpl);
    try {
      const { tools } = await harness.mcpClient.listTools();
      const names = new Set(tools.map((t) => t.name));

      // Read + Tier 1 write tools from the docs resources present
      expect(names.has('itflow_list_assets')).toBe(true);
      expect(names.has('itflow_create_asset')).toBe(true);
      expect(names.has('itflow_renew_software')).toBe(true);
      expect(names.has('itflow_set_software_seats')).toBe(true);
      expect(names.has('itflow_list_domains')).toBe(true);
      expect(names.has('itflow_list_certificates')).toBe(true);
      expect(names.has('itflow_list_networks')).toBe(true);
      expect(names.has('itflow_list_services')).toBe(true);
      expect(names.has('itflow_create_document')).toBe(true);
      expect(names.has('itflow_list_racks')).toBe(true);
      expect(names.has('itflow_create_network_ip')).toBe(true);

      // Tier 3 destructive deletes hidden by default
      expect(names.has('itflow_delete_asset')).toBe(false);
      expect(names.has('itflow_delete_software')).toBe(false);
      expect(names.has('itflow_delete_domain')).toBe(false);
      expect(names.has('itflow_delete_certificate')).toBe(false);
      expect(names.has('itflow_delete_network')).toBe(false);
      expect(names.has('itflow_delete_service')).toBe(false);
      expect(names.has('itflow_delete_document')).toBe(false);
      expect(names.has('itflow_delete_rack')).toBe(false);
      expect(names.has('itflow_delete_network_ip')).toBe(false);

      // Other modules excluded
      expect(names.has('itflow_list_clients')).toBe(false);
      expect(names.has('itflow_list_tickets')).toBe(false);

      const res = await harness.mcpClient.callTool({
        name: 'itflow_get_asset',
        arguments: { asset_id: 7 },
      });
      expect(res.isError).toBeFalsy();
      expect(res.structuredContent).toEqual({
        item: { asset_id: '7', asset_name: 'srv-01' },
      });
    } finally {
      await harness.close();
    }
  });

  it('registers billing, contracts, and ops modules with zero duplicate tool names and proper Tier 2/3 gating', async () => {
    const { fetchImpl } = createMockFetch(() => ({
      body: {
        success: 'True',
        count: 1,
        data: [{ technician_id: '2', technician_name: 'Alice' }],
      },
    }));

    const allModulesConfig = makeConfig({
      modules: ['clients', 'support', 'docs', 'billing', 'contracts', 'ops'],
    });

    // Default safety: Read + Tier 1 enabled; Tier 2 and Tier 3 hidden
    const defaultHarness = await connectTestClient(allModulesConfig, fetchImpl);
    try {
      const { tools } = await defaultHarness.mcpClient.listTools();
      const names = new Set(tools.map((t) => t.name));
      expect(names.size).toBe(tools.length);

      // Billing, Contracts, Ops Tier 0/1 present
      expect(names.has('itflow_list_invoices')).toBe(true);
      expect(names.has('itflow_mark_invoice_sent')).toBe(true);
      expect(names.has('itflow_create_payment')).toBe(true);
      expect(names.has('itflow_activate_contract')).toBe(true);
      expect(names.has('itflow_create_event')).toBe(true);
      expect(names.has('itflow_list_agents')).toBe(true);

      // Tier 2 External Actions hidden by default
      expect(names.has('itflow_send_invoice')).toBe(false);
      expect(names.has('itflow_send_quote')).toBe(false);
      expect(names.has('itflow_create_payment_and_send_receipt')).toBe(false);
      expect(names.has('itflow_send_payment_receipt')).toBe(false);
      expect(names.has('itflow_create_recurring_invoice_and_invoice_now')).toBe(false);
      expect(names.has('itflow_send_contract_for_signature')).toBe(false);
      expect(names.has('itflow_send_event_invites')).toBe(false);
      expect(names.has('itflow_skip_event_occurrence')).toBe(false);

      // Tier 3 Destructive deletes hidden by default
      expect(names.has('itflow_delete_invoice')).toBe(false);
      expect(names.has('itflow_delete_contract')).toBe(false);
      expect(names.has('itflow_delete_event')).toBe(false);

      const agentRes = await defaultHarness.mcpClient.callTool({
        name: 'itflow_get_agent',
        arguments: { technician_id: 2 },
      });
      expect(agentRes.isError).toBeFalsy();
      expect(agentRes.structuredContent).toEqual({
        item: { technician_id: '2', technician_name: 'Alice' },
      });
    } finally {
      await defaultHarness.close();
    }

    // Opt-in to Tier 2 + Tier 3 across all modules
    const fullHarness = await connectTestClient(
      makeConfig({
        modules: ['clients', 'support', 'docs', 'billing', 'contracts', 'ops'],
        safety: {
          readOnly: false,
          allowExternalActions: true,
          allowDestructive: true,
        },
      }),
      fetchImpl,
    );
    try {
      const { tools } = await fullHarness.mcpClient.listTools();
      const names = new Set(tools.map((t) => t.name));
      expect(names.size).toBe(tools.length);

      expect(names.has('itflow_send_invoice')).toBe(true);
      expect(names.has('itflow_send_contract_for_signature')).toBe(true);
      expect(names.has('itflow_send_event_invites')).toBe(true);
      expect(names.has('itflow_delete_invoice')).toBe(true);
      expect(names.has('itflow_delete_contract')).toBe(true);
      expect(names.has('itflow_delete_event')).toBe(true);
    } finally {
      await fullHarness.close();
    }
  });

  it('gates the milestone 0.2.0 tools by tier, and file reading by its setting', async () => {
    const modules: ItflowConfig['modules'] = ['clients', 'support', 'docs'];
    const namesFor = (overrides: Partial<ItflowConfig>) =>
      new Set(
        createItflowServer({ config: makeConfig({ modules, ...overrides }) }).registeredTools.map(
          (t) => t.name,
        ),
      );
    const byTier = {
      read: ['itflow_list_portal_invites', 'itflow_list_software_keys', 'itflow_list_files', 'itflow_list_folders', 'itflow_list_kb_articles', 'itflow_read_file_content'],
      write: ['itflow_request_internal_task_approval', 'itflow_cancel_portal_invite', 'itflow_create_software_keys', 'itflow_update_file', 'itflow_create_folder', 'itflow_update_kb_article', 'itflow_upload_text_file'],
      external: ['itflow_request_client_task_approval', 'itflow_invite_contact_to_portal', 'itflow_publish_kb_article', 'itflow_unarchive_published_kb_article'],
      destructive: ['itflow_delete_task_approval', 'itflow_delete_software_key', 'itflow_delete_file', 'itflow_delete_folder', 'itflow_delete_kb_article'],
    };
    const expectTiers = (names: Set<string>, enabled: string[]) => {
      for (const [tier, tools] of Object.entries(byTier)) {
        for (const tool of tools) expect(names.has(tool), tool).toBe(enabled.includes(tier));
      }
    };

    const safety = { readOnly: false, allowExternalActions: false, allowDestructive: false };
    expectTiers(namesFor({ safety }), ['read', 'write']);
    expectTiers(namesFor({ safety: { ...safety, allowExternalActions: true } }), ['read', 'write', 'external']);
    expectTiers(namesFor({ safety: { ...safety, allowDestructive: true } }), ['read', 'write', 'destructive']);
    expectTiers(
      namesFor({ safety: { readOnly: true, allowExternalActions: true, allowDestructive: true } }),
      ['read'],
    );

    const off = namesFor({ fileReadExtensions: [] });
    expect(off.has('itflow_read_file_content')).toBe(false);
    expect(off.has('itflow_upload_text_file')).toBe(true);
  });

  it('passes the configured readable extensions to tool handlers', async () => {
    const { fetchImpl } = createMockFetch((req) =>
      req.parsedUrl.pathname.endsWith('download.php')
        ? { file: 'hostname fw-01' }
        : { body: { success: 'True', count: 1, data: [{ file_ext: 'cfg', file_name: 'fw.cfg', file_size: 14 }] } },
    );
    for (const [fileReadExtensions, isError] of [[['cfg'], false], [['txt'], true]] as const) {
      const harness = await connectTestClient(
        makeConfig({ modules: ['docs'], fileReadExtensions: [...fileReadExtensions] }),
        fetchImpl,
      );
      try {
        const res = await harness.mcpClient.callTool({
          name: 'itflow_read_file_content',
          arguments: { file_id: 8 },
        });
        expect(Boolean(res.isError)).toBe(isError);
      } finally {
        await harness.close();
      }
    }
  });
});
