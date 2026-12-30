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
  billingFrequencySchema,
  billingTaxIdSchema,
  quoteLineItemCreateSchema,
  sentMethodSchema,
} from './shared.js';

const quoteRecurringMappingSchema = z
  .object({
    to: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('0 to create a new Recurring Invoice, or an existing Recurring Invoice ID.'),
    start: isoDateSchema.describe('First invoice date (YYYY-MM-DD) for a new Recurring Invoice.'),
  })
  .optional();

/** Every status ITFlow stores. */
const quoteStatusSchema = z.enum(['Draft', 'Sent', 'Viewed', 'Accepted', 'Declined', 'Invoiced']);

export const quoteTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_quotes',
    title: 'List Quotes',
    description:
      `List ITFlow Quotes visible to the API Key Agent (including tax breakdown fields), newest first, optionally filtered by Client and status. ${describeScan('Quotes', 'newest')}`,
    module: 'billing',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      quote_status: quoteStatusSchema
        .optional()
        .describe('Only Quotes with this status.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      listNewestFirst(client, 'quotes/read.php', {
        idField: 'quote_id',
        query: { client_id: args.client_id },
        matches: args.quote_status && ((quote) => quote.quote_status === args.quote_status),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_quote',
    title: 'Get Quote',
    description: 'Fetch a single ITFlow Quote by quote_id, including tax breakdown fields.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      quote_id: z.number().int().min(1).describe('ID of the Quote to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'quotes/read.php',
        { quote_id: args.quote_id, client_id: args.client_id },
        'Quote',
      ),
  }),

  defineTool({
    name: 'itflow_create_quote',
    title: 'Create Quote',
    description:
      'Create a new Draft ITFlow Quote for a Client with optional one-time and recurring line items. Never emails the Client.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      date: isoDateSchema.describe('Quote date (YYYY-MM-DD; defaults to today).'),
      expire: isoDateSchema.describe('Quote expiry date (YYYY-MM-DD; defaults to +30 days).'),
      scope: z.string().max(255).optional().describe('Quote scope/summary.'),
      category_id: z.number().int().min(0).optional().describe('Income category ID.'),
      discount: z.number().min(0).optional().describe('Flat discount amount off the Quote.'),
      discount_percent: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('Percentage discount off eligible lines (0 for none).'),
      note: z.string().optional().describe('Note shown on the Quote.'),
      items: z
        .array(quoteLineItemCreateSchema)
        .max(100)
        .optional()
        .describe('Optional initial line items (up to 100).'),
    },
    handler: async (args, { client }) =>
      client.create('quotes/create.php', {
        client_id: args.client_id,
        date: args.date,
        expire: args.expire,
        scope: args.scope,
        category_id: args.category_id,
        discount: args.discount,
        discount_percent: args.discount_percent,
        note: args.note,
        items: args.items,
      }),
  }),

  defineTool({
    name: 'itflow_update_quote',
    title: 'Update Quote',
    description:
      'Update header fields on an ITFlow Quote (date, expire, scope, category_id, discount, discount_percent, note).',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      quote_id: z.number().int().min(1).describe('ID of the Quote to update.'),
      date: isoDateSchema.describe('Updated Quote date (YYYY-MM-DD).'),
      expire: isoDateSchema.describe('Updated expiry date (YYYY-MM-DD).'),
      scope: z.string().max(255).optional().describe('Updated scope.'),
      category_id: z.number().int().min(0).optional().describe('Updated income category ID.'),
      discount: z.number().min(0).optional().describe('Updated flat discount amount.'),
      discount_percent: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('Updated percentage discount (0 for none).'),
      note: z.string().optional().describe('Updated note.'),
    },
    handler: async (args, { client }) => {
      if (
        args.date === undefined &&
        args.expire === undefined &&
        args.scope === undefined &&
        args.category_id === undefined &&
        args.discount === undefined &&
        args.discount_percent === undefined &&
        args.note === undefined
      ) {
        throw new Error(
          'Provide at least one field to update: date, expire, scope, category_id, discount, discount_percent, or note.',
        );
      }
      return client.mutate('quotes/update.php', {
        client_id: args.client_id,
        quote_id: args.quote_id,
        date: args.date,
        expire: args.expire,
        scope: args.scope,
        category_id: args.category_id,
        discount: args.discount,
        discount_percent: args.discount_percent,
        note: args.note,
      });
    },
  }),

  defineTool({
    name: 'itflow_mark_quote_sent',
    title: 'Mark Quote Sent',
    description: 'Mark an ITFlow Quote as Sent without emailing the Client.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      quote_id: z.number().int().min(1).describe('ID of the Quote to mark sent.'),
      sent_method: sentMethodSchema,
      note: z.string().max(500).optional().describe('Optional history note.'),
    },
    handler: async (args, { client }) =>
      client.mutate('quotes/mark_sent.php', {
        client_id: args.client_id,
        quote_id: args.quote_id,
        sent_method: args.sent_method,
        note: args.note,
      }),
  }),

  defineTool({
    name: 'itflow_send_quote',
    title: 'Send Quote',
    description:
      'External Action: Email an ITFlow Quote to Client Contacts with a review/acceptance link and optional PDF attachment.',
    module: 'billing',
    tier: 'external',
    inputSchema: {
      quote_id: z.number().int().min(1).describe('ID of the Quote to email.'),
      client_id: optionalWriteClientIdSchema,
      contact_ids: z
        .array(z.number().int().min(1))
        .min(1)
        .optional()
        .describe(
          'Specific Client Contact IDs to email (omit to use the Client primary Contact).',
        ),
      note: z
        .string()
        .max(2000)
        .optional()
        .describe('Optional note shown at the top of the email.'),
      attach_pdf: z
        .boolean()
        .optional()
        .describe('Whether to attach the Quote PDF (omit for Instance default).'),
    },
    handler: async (args, { client }) =>
      client.mutate('quotes/send.php', {
        quote_id: args.quote_id,
        client_id: args.client_id,
        contact_ids: args.contact_ids,
        note: args.note,
        attach_pdf: toItflowFlag(args.attach_pdf),
      }),
  }),

  defineTool({
    name: 'itflow_accept_quote',
    title: 'Accept Quote',
    description: 'Record that a Client accepted an ITFlow Quote (marks status Accepted).',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      quote_id: z.number().int().min(1).describe('ID of the Quote to mark Accepted.'),
    },
    handler: async (args, { client }) =>
      client.mutate('quotes/accept.php', {
        client_id: args.client_id,
        quote_id: args.quote_id,
      }),
  }),

  defineTool({
    name: 'itflow_decline_quote',
    title: 'Decline Quote',
    description: 'Record that a Client declined an ITFlow Quote (marks status Declined).',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      quote_id: z.number().int().min(1).describe('ID of the Quote to mark Declined.'),
    },
    handler: async (args, { client }) =>
      client.mutate('quotes/decline.php', {
        client_id: args.client_id,
        quote_id: args.quote_id,
      }),
  }),

  defineTool({
    name: 'itflow_convert_quote_to_invoice',
    title: 'Convert Quote to Invoice',
    description:
      'Convert an Accepted ITFlow Quote into a Draft Invoice (for one-time lines) and/or Recurring Invoice(s) (for recurring lines). Marks the Quote Invoiced without emailing the Client.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      quote_id: z.number().int().min(1).describe('ID of the Accepted Quote to convert.'),
      client_id: optionalWriteClientIdSchema,
      date: isoDateSchema.describe('Invoice date (YYYY-MM-DD; defaults to today).'),
      first_period: z
        .boolean()
        .optional()
        .describe('When true, also place the first period of recurring lines on the one-time Invoice.'),
      recurring: z
        .object({
          month: quoteRecurringMappingSchema,
          quarter: quoteRecurringMappingSchema,
          year: quoteRecurringMappingSchema,
        })
        .optional()
        .describe('Per-frequency destination mapping for recurring Quote lines.'),
      ticket_covered: z
        .boolean()
        .optional()
        .describe(
          'When true, include time from the originating Ticket on the converted Invoice rather than leaving it to bill separately.',
        ),
    },
    handler: async (args, { client }) =>
      client.mutate('quotes/invoice.php', {
        quote_id: args.quote_id,
        client_id: args.client_id,
        date: args.date,
        first_period: toItflowFlag(args.first_period),
        recurring: args.recurring,
        ticket_covered: toItflowFlag(args.ticket_covered),
      }),
  }),

  defineTool({
    name: 'itflow_delete_quote',
    title: 'Delete Quote',
    description:
      'Permanently delete an ITFlow Quote along with its line items and history. Irreversible.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      quote_id: z.number().int().min(1).describe('ID of the Quote to permanently delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('quotes/delete.php', {
        client_id: args.client_id,
        quote_id: args.quote_id,
      }),
  }),

  defineTool({
    name: 'itflow_list_quote_items',
    title: 'List Quote Items',
    description: 'List line items belonging to a specific ITFlow Quote.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      quote_id: z.number().int().min(1).describe('ID of the Quote whose line items to list.'),
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('quote_items/read.php', {
        quote_id: args.quote_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_quote_item',
    title: 'Get Quote Item',
    description: 'Fetch a single Quote line item by item_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Quote line item to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'quote_items/read.php',
        { item_id: args.item_id, client_id: args.client_id },
        'Quote item',
      ),
  }),

  defineTool({
    name: 'itflow_create_quote_item',
    title: 'Create Quote Item',
    description: 'Add a line item to an editable ITFlow Quote and recalculate totals.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      quote_id: z.number().int().min(1).describe('ID of the Quote to add the line item to.'),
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
      frequency: billingFrequencySchema.describe(
        'Optional recurring cadence (omit for one-time; month, quarter, or year).',
      ),
    },
    handler: async (args, { client }) =>
      client.create('quote_items/create.php', {
        quote_id: args.quote_id,
        client_id: args.client_id,
        product_id: args.product_id,
        name: args.name,
        description: args.description,
        qty: args.qty,
        price: args.price,
        tax_id: args.tax_id,
        frequency: args.frequency,
      }),
  }),

  defineTool({
    name: 'itflow_update_quote_item',
    title: 'Update Quote Item',
    description: 'Update an existing line item on an editable ITFlow Quote.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Quote line item to update.'),
      client_id: optionalWriteClientIdSchema,
      name: z.string().min(1).max(200).optional().describe('Updated line item name.'),
      description: z.string().optional().describe('Updated description.'),
      qty: z.number().positive().optional().describe('Updated quantity (> 0).'),
      price: z.number().optional().describe('Updated unit price.'),
      tax_id: billingTaxIdSchema,
      frequency: z
        .enum(['', 'month', 'quarter', 'year'])
        .optional()
        .describe('Updated frequency ("" for one-time, or month, quarter, year).'),
    },
    handler: async (args, { client }) =>
      client.mutate('quote_items/update.php', {
        item_id: args.item_id,
        client_id: args.client_id,
        name: args.name,
        description: args.description,
        qty: args.qty,
        price: args.price,
        tax_id: args.tax_id,
        frequency: args.frequency,
      }),
  }),

  defineTool({
    name: 'itflow_delete_quote_item',
    title: 'Delete Quote Item',
    description: 'Permanently delete a line item from an editable ITFlow Quote.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      item_id: z.number().int().min(1).describe('ID of the Quote line item to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('quote_items/delete.php', {
        item_id: args.item_id,
        client_id: args.client_id,
      }),
  }),
];
