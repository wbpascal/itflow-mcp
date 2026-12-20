import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';
import {
  billingFrequencySchema,
  billingLineItemCreateSchema,
  billingTaxIdSchema,
} from './shared.js';

const recurringSeatFields = {
  seat_source: z
    .enum(['none', 'users', 'contacts', 'assets', 'managed', 'license'])
    .optional()
    .describe(
      'Optional dynamic seat-count source for a recurring line: users, contacts, assets, managed, license, or none to disable.',
    ),
  seat_tag: z.number().int().min(0).optional().describe('Optional Tag ID filter for seat counting.'),
  seat_types: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .describe('Optional Asset type filter for seat counting.'),
  seat_rmm: z.string().optional().describe('Optional RMM filter for managed seat counting.'),
  seat_software_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Software ID for license seat counting.'),
  seat_count: z.string().optional().describe('Seat count mode for license counting.'),
  seat_minimum: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Minimum billed seat quantity.'),
};

const createRecurringInputSchema = {
  client_id: writeClientIdSchema,
  items: z
    .array(billingLineItemCreateSchema)
    .min(1)
    .max(100)
    .describe('Required list of 1 to 100 line items for the Recurring Invoice.'),
  frequency: billingFrequencySchema,
  start_date: isoDateSchema.describe('First scheduled run date (YYYY-MM-DD; defaults to today).'),
  scope: z.string().max(255).optional().describe('Scope shown on each generated Invoice.'),
  note: z.string().optional().describe('Note carried onto each generated Invoice.'),
  category_id: z.number().int().min(0).optional().describe('Income category ID.'),
  discount: z.number().min(0).optional().describe('Flat discount amount off each Invoice.'),
  discount_percent: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe('Percentage discount off eligible lines on each Invoice.'),
};

export const recurringInvoiceTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_recurring_invoices',
    title: 'List Recurring Invoices',
    description:
      'List ITFlow Recurring Invoices visible to the API Key Agent, optionally filtered by client_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('recurring_invoices/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_recurring_invoice',
    title: 'Get Recurring Invoice',
    description: 'Fetch a single ITFlow Recurring Invoice by recurring_invoice_id, including its line items.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      recurring_invoice_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Recurring Invoice to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'recurring_invoices/read.php',
        { recurring_invoice_id: args.recurring_invoice_id, client_id: args.client_id },
        'Recurring Invoice',
      ),
  }),

  defineTool({
    name: 'itflow_create_recurring_invoice',
    title: 'Create Recurring Invoice',
    description:
      'Create a new ITFlow Recurring Invoice schedule with its line items without immediately invoicing or emailing the Client.',
    module: 'billing',
    tier: 'write',
    inputSchema: createRecurringInputSchema,
    handler: async (args, { client }) =>
      client.create('recurring_invoices/create.php', {
        client_id: args.client_id,
        items: args.items,
        frequency: args.frequency,
        start_date: args.start_date,
        scope: args.scope,
        note: args.note,
        category_id: args.category_id,
        discount: args.discount,
        discount_percent: args.discount_percent,
        invoice_now: 0,
      }),
  }),

  defineTool({
    name: 'itflow_create_recurring_invoice_and_invoice_now',
    title: 'Create Recurring Invoice and Invoice Now',
    description:
      'External Action: Create a Recurring Invoice and immediately generate and send its first Invoice to the Client Contacts.',
    module: 'billing',
    tier: 'external',
    inputSchema: createRecurringInputSchema,
    handler: async (args, { client }) =>
      client.create('recurring_invoices/create.php', {
        client_id: args.client_id,
        items: args.items,
        frequency: args.frequency,
        start_date: args.start_date,
        scope: args.scope,
        note: args.note,
        category_id: args.category_id,
        discount: args.discount,
        discount_percent: args.discount_percent,
        invoice_now: 1,
      }),
  }),

  defineTool({
    name: 'itflow_update_recurring_invoice',
    title: 'Update Recurring Invoice',
    description:
      'Update fields on an ITFlow Recurring Invoice (frequency, next_date, scope, note, category_id, discount, discount_percent).',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      recurring_invoice_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Recurring Invoice to update.'),
      frequency: billingFrequencySchema,
      next_date: isoDateSchema.describe('Next run date (YYYY-MM-DD).'),
      scope: z.string().max(255).optional().describe('Updated scope.'),
      note: z.string().optional().describe('Updated note.'),
      category_id: z.number().int().min(0).optional().describe('Updated income category ID.'),
      discount: z.number().min(0).optional().describe('Updated flat discount amount.'),
      discount_percent: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('Updated percentage discount (0 for none).'),
    },
    handler: async (args, { client }) => {
      if (
        args.frequency === undefined &&
        args.next_date === undefined &&
        args.scope === undefined &&
        args.note === undefined &&
        args.category_id === undefined &&
        args.discount === undefined &&
        args.discount_percent === undefined
      ) {
        throw new Error(
          'Provide at least one field to update: frequency, next_date, scope, note, category_id, discount, or discount_percent.',
        );
      }
      return client.mutate('recurring_invoices/update.php', {
        client_id: args.client_id,
        recurring_invoice_id: args.recurring_invoice_id,
        frequency: args.frequency,
        next_date: args.next_date,
        scope: args.scope,
        note: args.note,
        category_id: args.category_id,
        discount: args.discount,
        discount_percent: args.discount_percent,
      });
    },
  }),

  defineTool({
    name: 'itflow_set_recurring_invoice_status',
    title: 'Set Recurring Invoice Status',
    description: 'Pause or resume (activate) an ITFlow Recurring Invoice.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      recurring_invoice_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Recurring Invoice to pause or resume.'),
      status: z
        .enum(['active', 'paused'])
        .describe('Target status: "active" to resume or "paused" to pause.'),
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_invoices/status.php', {
        client_id: args.client_id,
        recurring_invoice_id: args.recurring_invoice_id,
        status: args.status === 'active' ? 1 : 0,
      }),
  }),

  defineTool({
    name: 'itflow_delete_recurring_invoice',
    title: 'Delete Recurring Invoice',
    description:
      'Permanently delete an ITFlow Recurring Invoice along with its line items, history, and autopay configuration. Previously generated Invoices remain.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      recurring_invoice_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Recurring Invoice to permanently delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_invoices/delete.php', {
        client_id: args.client_id,
        recurring_invoice_id: args.recurring_invoice_id,
      }),
  }),

  defineTool({
    name: 'itflow_list_recurring_invoice_items',
    title: 'List Recurring Invoice Items',
    description: 'List line items belonging to a specific ITFlow Recurring Invoice.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      recurring_invoice_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Recurring Invoice whose line items to list.'),
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('recurring_invoice_items/read.php', {
        recurring_invoice_id: args.recurring_invoice_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_recurring_invoice_item',
    title: 'Get Recurring Invoice Item',
    description: 'Fetch a single Recurring Invoice line item by item_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Recurring Invoice line item to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'recurring_invoice_items/read.php',
        { item_id: args.item_id, client_id: args.client_id },
        'Recurring Invoice item',
      ),
  }),

  defineTool({
    name: 'itflow_create_recurring_invoice_item',
    title: 'Create Recurring Invoice Item',
    description: 'Add a line item to an ITFlow Recurring Invoice and recalculate its total.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      recurring_invoice_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Recurring Invoice to add the line item to.'),
      client_id: optionalWriteClientIdSchema,
      product_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Optional Product ID to supply default name, description, and price.'),
      name: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe('Line item name (required unless product_id supplies it).'),
      description: z.string().optional().describe('Line item description.'),
      qty: z.number().positive().optional().describe('Quantity (> 0; defaults to 1).'),
      price: z
        .number()
        .optional()
        .describe('Unit price (required unless product_id supplies it).'),
      tax_id: billingTaxIdSchema,
      ...recurringSeatFields,
    },
    handler: async (args, { client }) =>
      client.create('recurring_invoice_items/create.php', {
        recurring_invoice_id: args.recurring_invoice_id,
        client_id: args.client_id,
        product_id: args.product_id,
        name: args.name,
        description: args.description,
        qty: args.qty,
        price: args.price,
        tax_id: args.tax_id,
        seat_source: args.seat_source,
        seat_tag: args.seat_tag,
        seat_types: args.seat_types,
        seat_rmm: args.seat_rmm,
        seat_software_id: args.seat_software_id,
        seat_count: args.seat_count,
        seat_minimum: args.seat_minimum,
      }),
  }),

  defineTool({
    name: 'itflow_update_recurring_invoice_item',
    title: 'Update Recurring Invoice Item',
    description: 'Update an existing line item on an ITFlow Recurring Invoice.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Recurring Invoice line item to update.'),
      client_id: optionalWriteClientIdSchema,
      name: z.string().min(1).max(200).optional().describe('Updated line item name.'),
      description: z.string().optional().describe('Updated description.'),
      qty: z.number().positive().optional().describe('Updated quantity (> 0).'),
      price: z.number().optional().describe('Updated unit price.'),
      tax_id: billingTaxIdSchema,
      ...recurringSeatFields,
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_invoice_items/update.php', {
        item_id: args.item_id,
        client_id: args.client_id,
        name: args.name,
        description: args.description,
        qty: args.qty,
        price: args.price,
        tax_id: args.tax_id,
        seat_source: args.seat_source,
        seat_tag: args.seat_tag,
        seat_types: args.seat_types,
        seat_rmm: args.seat_rmm,
        seat_software_id: args.seat_software_id,
        seat_count: args.seat_count,
        seat_minimum: args.seat_minimum,
      }),
  }),

  defineTool({
    name: 'itflow_delete_recurring_invoice_item',
    title: 'Delete Recurring Invoice Item',
    description: 'Permanently delete a line item from an ITFlow Recurring Invoice.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Recurring Invoice line item to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_invoice_items/delete.php', {
        item_id: args.item_id,
        client_id: args.client_id,
      }),
  }),
];
