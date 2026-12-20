import { describe, expect, it } from 'vitest';
import { ItflowClient } from '../../src/client.js';
import { billingModuleTools } from '../../src/modules/billing/index.js';
import { createMockFetch } from '../helpers/mock-fetch.js';

function findTool(name: string) {
  const tool = billingModuleTools.find((t) => t.name === name);
  if (!tool) throw new Error(`Missing tool ${name}`);
  return tool;
}

function makeCtx(client: ItflowClient) {
  return {
    client,
    safety: { readOnly: false, allowExternalActions: true, allowDestructive: true },
  };
}

const EXPECTED_EXTERNAL_TOOLS = new Set([
  'itflow_send_invoice',
  'itflow_create_recurring_invoice_and_invoice_now',
  'itflow_send_quote',
  'itflow_create_payment_and_send_receipt',
  'itflow_send_payment_receipt',
]);

describe('billing module tools', () => {
  it('enforces unique tool names, billing module tag, and exact safety tier invariants', () => {
    const names = new Set<string>();
    for (const tool of billingModuleTools) {
      expect(tool.module).toBe('billing');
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
    expect(billingModuleTools.length).toBe(68);
  });

  it('routes invoice CRUD, mark_sent, send (Tier 2), cancel, delete, and invoice_items endpoints', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return {
          body: {
            success: 'True',
            count: '1',
            invoice_reference: 'INV-100',
            amount: 250,
            data: [{ insert_id: 100 }],
          },
        };
      }
      if (req.parsedUrl.pathname.endsWith('send.php')) {
        return {
          body: {
            success: 'True',
            count: 1,
            emailed_to: ['billing@acme.test'],
            status: 'Sent',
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

    const created = await findTool('itflow_create_invoice').handler(
      {
        client_id: 5,
        scope: 'Monthly MSP',
        items: [{ product_id: 4, qty: 2 }, { name: 'Setup', price: 150, tax_id: 'default' }],
      },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/invoices/create.php');
    expect(created).toEqual({ insert_id: 100, invoice_reference: 'INV-100', amount: 250 });

    await expect(
      findTool('itflow_update_invoice').handler({ client_id: 5, invoice_id: 100 }, ctx),
    ).rejects.toThrow(/at least one field/i);

    await findTool('itflow_mark_invoice_sent').handler(
      { client_id: 5, invoice_id: 100, sent_method: 'Hand Delivered', note: 'Given on site' },
      ctx,
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/invoices/mark_sent.php');

    const sent = await findTool('itflow_send_invoice').handler(
      { invoice_id: 100, kind: 'reminder', attach_pdf: true, contact_ids: [3] },
      ctx,
    );
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/invoices/send.php');
    expect(requests[2]!.body).toEqual({
      invoice_id: 100,
      kind: 'reminder',
      attach_pdf: 1,
      contact_ids: [3],
    });
    expect(sent).toEqual({ count: 1, emailed_to: ['billing@acme.test'], status: 'Sent' });

    await findTool('itflow_cancel_invoice').handler({ client_id: 5, invoice_id: 100 }, ctx);
    await findTool('itflow_delete_invoice').handler({ client_id: 5, invoice_id: 100 }, ctx);
    expect(requests[3]!.parsedUrl.pathname).toBe('/api/v1/invoices/cancel.php');
    expect(requests[4]!.parsedUrl.pathname).toBe('/api/v1/invoices/delete.php');

    await findTool('itflow_create_invoice_item').handler(
      { invoice_id: 100, name: 'Labor', qty: 1.5, price: 120, tax_id: 'default' },
      ctx,
    );
    expect(requests[5]!.parsedUrl.pathname).toBe('/api/v1/invoice_items/create.php');
  });

  it('splits recurring invoice silent creation (Tier 1) from invoice_now (Tier 2) and preserves status warnings', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 22 }] } };
      }
      if (req.parsedUrl.pathname.endsWith('status.php')) {
        return {
          body: {
            success: 'True',
            count: 1,
            message: 'REC-22 resumed - its next date has passed, so move it on before it will run again.',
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

    await findTool('itflow_create_recurring_invoice').handler(
      { client_id: 5, items: [{ name: 'Managed Seat', price: 75, qty: 10 }], frequency: 'month' },
      ctx,
    );
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/recurring_invoices/create.php');
    expect(requests[0]!.body).toMatchObject({ invoice_now: 0 });

    await findTool('itflow_create_recurring_invoice_and_invoice_now').handler(
      { client_id: 5, items: [{ name: 'Managed Seat', price: 75, qty: 10 }], frequency: 'month' },
      ctx,
    );
    expect(requests[1]!.body).toMatchObject({ invoice_now: 1 });

    const resumed = await findTool('itflow_set_recurring_invoice_status').handler(
      { client_id: 5, recurring_invoice_id: 22, status: 'active' },
      ctx,
    );
    expect(requests[2]!.body).toEqual({ client_id: 5, recurring_invoice_id: 22, status: 1 });
    expect(resumed).toEqual({
      count: 1,
      message: 'REC-22 resumed - its next date has passed, so move it on before it will run again.',
    });

    await findTool('itflow_create_recurring_invoice_item').handler(
      {
        recurring_invoice_id: 22,
        name: 'M365 Seats',
        price: 15,
        seat_source: 'license',
        seat_software_id: 9,
        seat_minimum: 5,
      },
      ctx,
    );
    expect(requests[3]!.parsedUrl.pathname).toBe('/api/v1/recurring_invoice_items/create.php');
    expect(requests[3]!.body).toMatchObject({
      seat_source: 'license',
      seat_software_id: 9,
      seat_minimum: 5,
    });
  });

  it('handles quote lifecycle, payment receipt gating, products, taxes, expenses, and accounts', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      if (req.parsedUrl.pathname.endsWith('read.php')) {
        return { body: { success: 'True', count: 1, data: [{ tax_id: 1, tax_name: 'VAT' }] } };
      }
      if (req.parsedUrl.pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 33 }] } };
      }
      return { body: { success: 'True', count: 1 } };
    });
    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });
    const ctx = makeCtx(client);

    // Quotes
    await findTool('itflow_send_quote').handler({ quote_id: 8, attach_pdf: false }, ctx);
    expect(requests[0]!.parsedUrl.pathname).toBe('/api/v1/quotes/send.php');
    expect(requests[0]!.body).toEqual({ quote_id: 8, attach_pdf: 0 });

    await findTool('itflow_accept_quote').handler({ client_id: 5, quote_id: 8 }, ctx);
    await findTool('itflow_convert_quote_to_invoice').handler(
      { quote_id: 8, first_period: true, ticket_covered: false },
      ctx,
    );
    expect(requests[1]!.parsedUrl.pathname).toBe('/api/v1/quotes/accept.php');
    expect(requests[2]!.parsedUrl.pathname).toBe('/api/v1/quotes/invoice.php');
    expect(requests[2]!.body).toEqual({ quote_id: 8, first_period: 1, ticket_covered: 0 });

    // Payments: Tier 1 MUST explicitly send email_receipt: 0 so ITFlow never emails by default
    await findTool('itflow_create_payment').handler({ invoice_id: 100, amount: 50 }, ctx);
    expect(requests[3]!.parsedUrl.pathname).toBe('/api/v1/payments/create.php');
    expect(requests[3]!.body).toEqual({ invoice_id: 100, amount: 50, email_receipt: 0 });

    await findTool('itflow_create_payment_and_send_receipt').handler(
      { invoice_id: 100, amount: 50 },
      ctx,
    );
    expect(requests[4]!.body).toEqual({ invoice_id: 100, amount: 50, email_receipt: 1 });

    await findTool('itflow_send_payment_receipt').handler({ payment_id: 33 }, ctx);
    expect(requests[5]!.parsedUrl.pathname).toBe('/api/v1/payments/send.php');

    // Products, Taxes, Expenses, Accounts
    await findTool('itflow_create_product').handler(
      { product_name: 'Switch', product_price: 299, product_track_stock: true },
      ctx,
    );
    expect(requests[6]!.body).toEqual({
      product_name: 'Switch',
      product_price: 299,
      product_track_stock: 1,
    });

    await findTool('itflow_list_taxes').handler({ archived: true }, ctx);
    expect(requests[7]!.parsedUrl.pathname).toBe('/api/v1/taxes/read.php');
    expect(requests[7]!.parsedUrl.searchParams.get('archived')).toBe('1');

    await findTool('itflow_create_expense').handler(
      {
        expense_date: '2026-12-01',
        expense_amount: 42.5,
        expense_vendor_id: 2,
        expense_category_id: 3,
        expense_account_id: 'personal',
        expense_paid_by: 1,
        expense_billable: true,
      },
      ctx,
    );
    expect(requests[8]!.parsedUrl.pathname).toBe('/api/v1/expenses/create.php');
    expect(requests[8]!.body).toMatchObject({
      client_id: 0,
      expense_account_id: 'personal',
      expense_paid_by: 1,
      expense_billable: 1,
    });

    await findTool('itflow_create_account').handler(
      { account_name: 'Operating Checking', account_type: 1, account_currency_code: 'USD' },
      ctx,
    );
    expect(requests[9]!.parsedUrl.pathname).toBe('/api/v1/accounts/create.php');
  });
});
