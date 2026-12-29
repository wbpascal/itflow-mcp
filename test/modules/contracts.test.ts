import { describe, expect, it } from 'vitest';
import { ItflowClient } from '../../src/client.js';
import { contractsModuleTools } from '../../src/modules/contracts/index.js';
import { createMockFetch } from '../helpers/mock-fetch.js';

function findTool(name: string) {
  const tool = contractsModuleTools.find((t) => t.name === name);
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

describe('contracts module tools', () => {
  it('enforces unique tool names, contracts module tag, and exact safety tier invariants', () => {
    const names = new Set<string>();
    for (const tool of contractsModuleTools) {
      expect(tool.module).toBe('contracts');
      expect(names.has(tool.name)).toBe(false);
      names.add(tool.name);

      if (tool.name.startsWith('itflow_list_') || tool.name.startsWith('itflow_get_')) {
        expect(tool.tier).toBe('read');
      } else if (tool.name.startsWith('itflow_delete_')) {
        expect(tool.tier).toBe('destructive');
      } else if (tool.name === 'itflow_send_contract_for_signature') {
        expect(tool.tier).toBe('external');
      } else {
        expect(tool.tier).toBe('write');
      }
    }
    expect(contractsModuleTools.length).toBe(16);
  });

  it('routes contract lifecycle actions, signature gating, recurring links, and prepaid hours', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 14 }] } };
      }
      if (req.parsedUrl.pathname.endsWith('send.php')) {
        return {
          body: { success: 'True', count: 1, contract_signature_id: 77, emailed: 1 },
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

    await findTool('itflow_create_contract').handler(
      {
        client_id: 5,
        contract_name: 'Managed Support 2027',
        contract_type: 'managed',
        contract_auto_renew: true,
        contract_unlimited_hours: false,
      },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/contracts/create.php');
    expect(requests[0]!.body).toEqual({
      client_id: 5,
      contract_name: 'Managed Support 2027',
      contract_type: 'managed',
      contract_auto_renew: 1,
      contract_unlimited_hours: 0,
    });

    await findTool('itflow_activate_contract').handler(
      { contract_id: 14, start_date: '2027-01-01' },
      ctx,
    );
    await findTool('itflow_renew_contract').handler(
      { contract_id: 14, end_date: '2028-12-31' },
      ctx,
    );
    await findTool('itflow_cancel_contract').handler(
      { contract_id: 14, last_day: '2027-06-30', reason: 'Client downsizing' },
      ctx,
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/contracts/activate.php');
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/contracts/renew.php');
    expect(requests[3]!.parsedUrl.pathname).toBe('/api/v1/contracts/cancel.php');

    // Signature send validation + Tier 2 execution
    await expect(
      findTool('itflow_send_contract_for_signature').handler({ contract_id: 14 }, ctx),
    ).rejects.toThrow(/contract_signature_id|contact_id|to_name/);

    const sent = await findTool('itflow_send_contract_for_signature').handler(
      { contract_id: 14, contact_id: 9, note: 'Please sign by Friday' },
      ctx,
    );
    expect(requests[4]!.parsedUrl.pathname).toBe('/api/v1/contracts/send.php');
    expect(sent).toEqual({ count: 1, contract_signature_id: 77, emailed: 1 });

    await findTool('itflow_withdraw_contract_signature').handler(
      { contract_id: 14, contract_signature_id: 77 },
      ctx,
    );
    expect(requests[5]!.parsedUrl.pathname).toBe('/api/v1/contracts/withdraw.php');

    // Recurring link validation + call + unlink
    await expect(
      findTool('itflow_link_contract_recurring_invoice').handler({ contract_id: 14 }, ctx),
    ).rejects.toThrow(/recurring_invoice_id|item_name/);

    await findTool('itflow_link_contract_recurring_invoice').handler(
      { contract_id: 14, recurring_invoice_id: 22 },
      ctx,
    );
    await findTool('itflow_unlink_contract_recurring_invoice').handler({ contract_id: 14 }, ctx);
    expect(requests[6]!.parsedUrl.pathname).toBe('/api/v1/contracts/recurring.php');
    expect(requests[7]!.parsedUrl.pathname).toBe('/api/v1/contracts/unlink.php');

    // Prepaid hours block + draw + put back + deletes
    await findTool('itflow_add_contract_hours_block').handler(
      { contract_id: 14, hours: 10, bought: '2027-01-05', price: 1500, invoice: true },
      ctx,
    );
    expect(requests[8]!.parsedUrl.pathname).toBe('/api/v1/contract_hours/create.php');
    expect(requests[8]!.body).toMatchObject({ hours: 10, invoice: 1 });

    await findTool('itflow_draw_contract_hours').handler({ contract_id: 14, ticket_id: 88 }, ctx);
    await findTool('itflow_put_back_contract_hours').handler(
      { contract_id: 14, ticket_id: 88 },
      ctx,
    );
    await findTool('itflow_delete_contract_hours_block').handler({ contract_block_id: 14 }, ctx);
    await findTool('itflow_delete_contract').handler({ contract_id: 14 }, ctx);
    expect(requests[9]!.parsedUrl.pathname).toBe('/api/v1/contracts/draw.php');
    expect(requests[10]!.parsedUrl.pathname).toBe('/api/v1/contracts/put_back.php');
    expect(requests[11]!.parsedUrl.pathname).toBe('/api/v1/contract_hours/delete.php');
    expect(requests[12]!.parsedUrl.pathname).toBe('/api/v1/contracts/delete.php');
  });
});
