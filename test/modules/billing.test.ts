import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ItflowClient } from '../../src/client.js';
import { billingModuleTools } from '../../src/modules/billing/index.js';
import { createMockFetch } from '../helpers/mock-fetch.js';

function findTool(name: string) {
  const tool = billingModuleTools.find((t) => t.name === name);
  if (!tool) throw new Error(`Missing tool ${name}`);
  return tool;
}

function accepts(name: string, args: Record<string, unknown>) {
  return z.object(findTool(name).inputSchema).safeParse(args).success;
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
    expect(billingModuleTools.length).toBe(76);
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

  it('routes recurring expense tools and passes expense_id and next_date through', async () => {
    const { fetchImpl, requests } = createMockFetch((req) => {
      const { pathname } = req.parsedUrl;
      if (pathname.endsWith('read.php')) {
        return { body: { success: 'True', count: 1, data: [{ recurring_expense_id: 7 }] } };
      }
      if (pathname.endsWith('create.php')) {
        return { body: { success: 'True', count: '1', data: [{ insert_id: 7 }] } };
      }
      if (pathname.endsWith('record.php')) {
        return { body: { success: 'True', count: 1, expense_id: 90, next_date: null } };
      }
      if (pathname.endsWith('move_on.php')) {
        return { body: { success: 'True', count: 1, next_date: '2027-01-15' } };
      }
      if (pathname.endsWith('status.php')) {
        return { body: { success: 'True', count: 1, message: 'Hosting resumed.' } };
      }
      return { body: { success: 'True', count: 1 } };
    });
    const ctx = makeCtx(
      new ItflowClient({ baseUrl: 'https://itflow.hyperneon.io', apiKey: 'k', fetchImpl }),
    );
    const last = () => {
      const req = requests.at(-1)!;
      return [req.method, req.parsedUrl.pathname.replace('/api/v1/', ''), req.body];
    };
    const required = {
      recurring_expense_vendor_id: 2,
      recurring_expense_amount: 49.5,
      recurring_expense_frequency: 'month',
      recurring_expense_next_date: '2027-01-31',
      recurring_expense_account_id: 3,
      recurring_expense_category_id: 4,
    };

    await findTool('itflow_list_recurring_expenses').handler(
      { client_id: 0, limit: 10, offset: 20 },
      ctx,
    );
    expect(last()).toEqual(['GET', 'recurring_expenses/read.php', undefined]);
    expect(requests.at(-1)!.parsedUrl.search).toBe('?client_id=0&limit=10&offset=20');

    expect(
      await findTool('itflow_get_recurring_expense').handler({ recurring_expense_id: 7 }, ctx),
    ).toEqual({ item: { recurring_expense_id: 7 } });
    expect(requests.at(-1)!.parsedUrl.search).toBe('?recurring_expense_id=7');

    await findTool('itflow_create_recurring_expense').handler(required, ctx);
    expect(last()).toEqual([
      'POST',
      'recurring_expenses/create.php',
      { client_id: 0, recurring_expense_client_id: 0, ...required },
    ]);

    const covered = {
      ...required,
      recurring_expense_billing: 'covered',
      recurring_expense_recurring_invoice_id: 22,
      recurring_expense_tax_id: 1,
      recurring_expense_tax_amount: 4.5,
    };
    await findTool('itflow_create_recurring_expense').handler({ client_id: 5, ...covered }, ctx);
    expect(requests.at(-1)!.body).toEqual({
      client_id: 5,
      recurring_expense_client_id: 5,
      ...covered,
    });

    await findTool('itflow_update_recurring_expense').handler(
      {
        recurring_expense_id: 7,
        client_id: 5,
        recurring_expense_client_id: 0,
        recurring_expense_end_date: '',
        recurring_expense_payment_method: '',
      },
      ctx,
    );
    expect(last()).toEqual([
      'POST',
      'recurring_expenses/update.php',
      {
        recurring_expense_id: 7,
        client_id: 5,
        recurring_expense_client_id: 0,
        recurring_expense_end_date: '',
        recurring_expense_payment_method: '',
      },
    ]);

    const target = { recurring_expense_id: 7, client_id: 5 };
    const resumed = await findTool('itflow_set_recurring_expense_status').handler(
      { ...target, status: 'active' },
      ctx,
    );
    expect(last()).toEqual(['POST', 'recurring_expenses/status.php', { ...target, status: 1 }]);
    expect(resumed).toEqual({ count: 1, message: 'Hosting resumed.' });
    await findTool('itflow_set_recurring_expense_status').handler(
      { ...target, status: 'paused' },
      ctx,
    );
    expect(requests.at(-1)!.body).toEqual({ ...target, status: 0 });

    const recorded = await findTool('itflow_record_recurring_expense_now').handler(
      { ...target, run: '2027-01-31' },
      ctx,
    );
    expect(last()).toEqual([
      'POST',
      'recurring_expenses/record.php',
      { ...target, run: '2027-01-31' },
    ]);
    expect(recorded).toEqual({ count: 1, expense_id: 90, next_date: null });

    const moved = await findTool('itflow_move_on_recurring_expense').handler(target, ctx);
    expect(last()).toEqual(['POST', 'recurring_expenses/move_on.php', target]);
    expect(moved).toEqual({ count: 1, next_date: '2027-01-15' });

    await findTool('itflow_delete_recurring_expense').handler({ recurring_expense_id: 7 }, ctx);
    expect(last()).toEqual([
      'POST',
      'recurring_expenses/delete.php',
      { recurring_expense_id: 7, client_id: 0 },
    ]);
  });

  it('rejects recurring expense input that ITFlow would silently ignore or misread', async () => {
    const { fetchImpl, requests } = createMockFetch(() => ({ body: { success: 'True' } }));
    const ctx = makeCtx(
      new ItflowClient({ baseUrl: 'https://itflow.hyperneon.io', apiKey: 'k', fetchImpl }),
    );
    const create = findTool('itflow_create_recurring_expense');

    await expect(create.handler({ recurring_expense_billing: 'bill' }, ctx)).rejects.toThrow(
      /requires a Client/,
    );
    await expect(
      create.handler({ client_id: 5, recurring_expense_billing: 'covered' }, ctx),
    ).rejects.toThrow(/together/);
    await expect(
      create.handler({ client_id: 5, recurring_expense_recurring_invoice_id: 22 }, ctx),
    ).rejects.toThrow(/together/);
    await expect(
      findTool('itflow_update_recurring_expense').handler(
        {
          recurring_expense_id: 7,
          recurring_expense_client_id: 0,
          recurring_expense_billing: 'bill',
        },
        ctx,
      ),
    ).rejects.toThrow(/requires a Client/);
    expect(requests).toHaveLength(0);

    // ITFlow falls back to the next run when run is malformed, so it must never get through
    const record = 'itflow_record_recurring_expense_now';
    expect(accepts(record, { recurring_expense_id: 7 })).toBe(true);
    expect(accepts(record, { recurring_expense_id: 7, run: '2027-01-31' })).toBe(true);
    expect(accepts(record, { recurring_expense_id: 7, run: '31/01/2027' })).toBe(false);
    expect(accepts(record, { recurring_expense_id: 7, run: '' })).toBe(false);
    expect(findTool(record).idempotent).toBeUndefined();
    expect(findTool(record).description).toMatch(/NOT safe to repeat/);

    const update = 'itflow_update_recurring_expense';
    expect(accepts(update, { recurring_expense_id: 7, recurring_expense_end_date: '' })).toBe(true);
    expect(accepts(update, { recurring_expense_id: 7, recurring_expense_next_date: '' })).toBe(false);
    expect(accepts(update, { recurring_expense_id: 7, recurring_expense_frequency: 'week' })).toBe(false);
    expect(accepts(update, { recurring_expense_id: 7, recurring_expense_amount: 0 })).toBe(false);
    expect(accepts(update, { recurring_expense_id: 7, recurring_expense_markup: 1001 })).toBe(false);
    expect(accepts('itflow_create_recurring_expense', { recurring_expense_amount: 5 })).toBe(false);
  });
});
