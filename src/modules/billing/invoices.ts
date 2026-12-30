import { z } from 'zod';
import { describeScan, listNewestFirst } from '../../scan.js';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';
import {
  billingLineItemCreateSchema,
  billingTaxIdSchema,
  sentMethodSchema,
} from './shared.js';

/** Every status ITFlow stores. */
const invoiceStatusSchema = z.enum(['Draft', 'Sent', 'Viewed', 'Partial', 'Paid', 'Cancelled', 'Non-Billable']);

export const invoiceTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_invoices',
    title: 'List Invoices',
    description:
      `List ITFlow Invoices visible to the API Key Agent (including tax breakdown fields), newest first, optionally filtered by Client and status. ${describeScan('Invoices', 'newest')}`,
    module: 'billing',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      invoice_status: invoiceStatusSchema
        .optional()
        .describe('Only Invoices with this status. There is no status for overdue: compare invoice_due with today on Sent, Viewed and Partial Invoices.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      listNewestFirst(client, 'invoices/read.php', {
        idField: 'invoice_id',
        query: { client_id: args.client_id },
        matches: args.invoice_status && ((invoice) => invoice.invoice_status === args.invoice_status),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_invoice',
    title: 'Get Invoice',
    description: 'Fetch a single ITFlow Invoice by invoice_id, including tax breakdown fields.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      invoice_id: z.number().int().min(1).describe('ID of the Invoice to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'invoices/read.php',
        { invoice_id: args.invoice_id, client_id: args.client_id },
        'Invoice',
      ),
  }),

  defineTool({
    name: 'itflow_create_invoice',
    title: 'Create Invoice',
    description:
      'Create a new Draft ITFlow Invoice for a Client with optional line items. Never emails the Client; use itflow_mark_invoice_sent or itflow_send_invoice afterward.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      date: isoDateSchema.describe('Invoice date (YYYY-MM-DD; defaults to today).'),
      scope: z.string().max(255).optional().describe('Invoice scope/summary.'),
      category_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('Income category ID (0 for none).'),
      discount: z
        .number()
        .min(0)
        .optional()
        .describe('Flat discount amount off the Invoice (mutually exclusive with discount_percent).'),
      discount_percent: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('Percentage discount off eligible lines (0 clears percentage discount).'),
      note: z.string().optional().describe('Note shown on the Invoice.'),
      items: z
        .array(billingLineItemCreateSchema)
        .max(100)
        .optional()
        .describe('Optional initial line items (up to 100).'),
    },
    handler: async (args, { client }) =>
      client.create('invoices/create.php', {
        client_id: args.client_id,
        date: args.date,
        scope: args.scope,
        category_id: args.category_id,
        discount: args.discount,
        discount_percent: args.discount_percent,
        note: args.note,
        items: args.items,
      }),
  }),

  defineTool({
    name: 'itflow_update_invoice',
    title: 'Update Invoice',
    description:
      'Update header fields on an ITFlow Invoice (date, due, scope, category_id, discount, discount_percent, note). Omitted fields keep their current values.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      invoice_id: z.number().int().min(1).describe('ID of the Invoice to update.'),
      date: isoDateSchema.describe('Updated Invoice date (YYYY-MM-DD).'),
      due: isoDateSchema.describe('Updated due date (YYYY-MM-DD).'),
      scope: z.string().max(255).optional().describe('Updated Invoice scope.'),
      category_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('Updated income category ID.'),
      discount: z
        .number()
        .min(0)
        .optional()
        .describe('Updated flat discount amount.'),
      discount_percent: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('Updated percentage discount (0 for none).'),
      note: z.string().optional().describe('Updated Invoice note.'),
    },
    handler: async (args, { client }) => {
      if (
        args.date === undefined &&
        args.due === undefined &&
        args.scope === undefined &&
        args.category_id === undefined &&
        args.discount === undefined &&
        args.discount_percent === undefined &&
        args.note === undefined
      ) {
        throw new Error(
          'Provide at least one field to update: date, due, scope, category_id, discount, discount_percent, or note.',
        );
      }
      return client.mutate('invoices/update.php', {
        client_id: args.client_id,
        invoice_id: args.invoice_id,
        date: args.date,
        due: args.due,
        scope: args.scope,
        category_id: args.category_id,
        discount: args.discount,
        discount_percent: args.discount_percent,
        note: args.note,
      });
    },
  }),

  defineTool({
    name: 'itflow_mark_invoice_sent',
    title: 'Mark Invoice Sent',
    description:
      'Mark an ITFlow Invoice as Sent without emailing the Client (e.g., delivered via another channel).',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      invoice_id: z.number().int().min(1).describe('ID of the Invoice to mark sent.'),
      sent_method: sentMethodSchema,
      note: z.string().max(500).optional().describe('Optional history note.'),
    },
    handler: async (args, { client }) =>
      client.mutate('invoices/mark_sent.php', {
        client_id: args.client_id,
        invoice_id: args.invoice_id,
        sent_method: args.sent_method,
        note: args.note,
      }),
  }),

  defineTool({
    name: 'itflow_send_invoice',
    title: 'Send Invoice',
    description:
      'External Action: Email an ITFlow Invoice (or a payment reminder) to the Client Contacts with a payment link and optional PDF attachment (also sends SMS if configured).',
    module: 'billing',
    tier: 'external',
    inputSchema: {
      invoice_id: z.number().int().min(1).describe('ID of the Invoice to email.'),
      client_id: optionalWriteClientIdSchema,
      contact_ids: z
        .array(z.number().int().min(1))
        .min(1)
        .optional()
        .describe(
          'Specific Client Contact IDs to email (omit to use the Client primary and billing Contacts).',
        ),
      kind: z
        .enum(['invoice', 'reminder'])
        .optional()
        .describe('Email kind: "invoice" (default) or "reminder" for overdue/open balance.'),
      note: z
        .string()
        .max(2000)
        .optional()
        .describe('Optional note shown at the top of the email.'),
      attach_pdf: z
        .boolean()
        .optional()
        .describe('Whether to attach the Invoice PDF (omit for Instance default).'),
    },
    handler: async (args, { client }) =>
      client.mutate('invoices/send.php', {
        invoice_id: args.invoice_id,
        client_id: args.client_id,
        contact_ids: args.contact_ids,
        kind: args.kind,
        note: args.note,
        attach_pdf: toItflowFlag(args.attach_pdf),
      }),
  }),

  defineTool({
    name: 'itflow_cancel_invoice',
    title: 'Cancel Invoice',
    description:
      'Cancel an ITFlow Invoice (marks status Cancelled and returns tracked Product stock).',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      invoice_id: z.number().int().min(1).describe('ID of the Invoice to cancel.'),
    },
    handler: async (args, { client }) =>
      client.mutate('invoices/cancel.php', {
        client_id: args.client_id,
        invoice_id: args.invoice_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_invoice',
    title: 'Delete Invoice',
    description:
      'Permanently delete an ITFlow Invoice along with its line items, history, and payments (blocked if any payment cleared on a reconciled statement). Irreversible.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      invoice_id: z.number().int().min(1).describe('ID of the Invoice to permanently delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('invoices/delete.php', {
        client_id: args.client_id,
        invoice_id: args.invoice_id,
      }),
  }),

  defineTool({
    name: 'itflow_list_invoice_items',
    title: 'List Invoice Items',
    description: 'List line items belonging to a specific ITFlow Invoice.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      invoice_id: z.number().int().min(1).describe('ID of the Invoice whose line items to list.'),
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('invoice_items/read.php', {
        invoice_id: args.invoice_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_invoice_item',
    title: 'Get Invoice Item',
    description: 'Fetch a single Invoice line item by item_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Invoice line item to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'invoice_items/read.php',
        { item_id: args.item_id, client_id: args.client_id },
        'Invoice item',
      ),
  }),

  defineTool({
    name: 'itflow_create_invoice_item',
    title: 'Create Invoice Item',
    description:
      'Add a line item to an editable (unpaid) ITFlow Invoice and recalculate Invoice totals.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      invoice_id: z.number().int().min(1).describe('ID of the Invoice to add the line item to.'),
      client_id: optionalWriteClientIdSchema,
      name: z.string().min(1).max(200).describe('Line item name (required).'),
      description: z.string().optional().describe('Line item description.'),
      qty: z.number().positive().describe('Quantity (must be > 0).'),
      price: z.number().describe('Unit price.'),
      tax_id: billingTaxIdSchema,
      item_order: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('Display sort order (default 0).'),
      product_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('Optional Product ID for stock tracking (0 for none).'),
    },
    handler: async (args, { client }) =>
      client.create('invoice_items/create.php', {
        invoice_id: args.invoice_id,
        client_id: args.client_id,
        name: args.name,
        description: args.description,
        qty: args.qty,
        price: args.price,
        tax_id: args.tax_id,
        item_order: args.item_order,
        product_id: args.product_id,
      }),
  }),

  defineTool({
    name: 'itflow_update_invoice_item',
    title: 'Update Invoice Item',
    description:
      'Update an existing line item on an editable ITFlow Invoice and recalculate totals.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Invoice line item to update.'),
      client_id: optionalWriteClientIdSchema,
      name: z.string().min(1).max(200).optional().describe('Updated line item name.'),
      description: z.string().optional().describe('Updated line item description.'),
      qty: z.number().positive().optional().describe('Updated quantity (> 0).'),
      price: z.number().optional().describe('Updated unit price.'),
      tax_id: billingTaxIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('invoice_items/update.php', {
        item_id: args.item_id,
        client_id: args.client_id,
        name: args.name,
        description: args.description,
        qty: args.qty,
        price: args.price,
        tax_id: args.tax_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_invoice_item',
    title: 'Delete Invoice Item',
    description:
      'Permanently delete a line item from an editable ITFlow Invoice, returning tracked Product stock and recalculating totals.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Invoice line item to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('invoice_items/delete.php', {
        item_id: args.item_id,
        client_id: args.client_id,
      }),
  }),
];
