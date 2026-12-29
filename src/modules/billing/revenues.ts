import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  requiredIsoDateSchema,
  type ToolDefinition,
} from '../../tooling.js';

const revenueIdSchema = z.number().int().min(1);

const amountSchema = z
  .number()
  .refine((value) => value !== 0, 'Amount must not be 0')
  .describe("Amount received (must not be 0), in the Account's currency.");
const accountIdSchema = z.number().int().min(1).describe('ID of the active Account it went into.');
const categoryIdSchema = z.number().int().min(1).describe('ID of an active Income category.');

const revenueOptionalFields = {
  revenue_payment_method: z
    .string()
    .optional()
    .describe(
      'Exact name of a payment method configured in ITFlow for money coming in (empty string for none).',
    ),
  revenue_reference: z
    .string()
    .max(200)
    .optional()
    .describe('Reference, such as a check number (empty string clears it).'),
  revenue_description: z
    .string()
    .optional()
    .describe('Description of the Revenue (empty string clears it).'),
};

export const revenueTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_revenues',
    title: 'List Revenues',
    description:
      'List ITFlow Revenues (other income that is not an Invoice Payment, such as referral fees or supplier refunds), newest first, optionally filtered by client_id (0 for those of no Client). Excludes the incoming side of Transfers.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('revenues/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_revenue',
    title: 'Get Revenue',
    description: 'Fetch a single ITFlow Revenue (other income) by revenue_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      revenue_id: revenueIdSchema.describe('ID of the Revenue to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'revenues/read.php',
        { revenue_id: args.revenue_id, client_id: args.client_id },
        'Revenue',
      ),
  }),

  defineTool({
    name: 'itflow_create_revenue',
    title: 'Create Revenue',
    description:
      'Record ITFlow Revenue (other income), optionally from a Client. For money received against an Invoice use itflow_create_payment; for money moved between Accounts use itflow_create_transfer.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      client_id: optionalWriteClientIdSchema.describe(
        'Client ID the Revenue came from (0 or omitted for none; required for Client-restricted API Keys).',
      ),
      revenue_date: requiredIsoDateSchema.describe('Date the money came in (YYYY-MM-DD).'),
      revenue_amount: amountSchema,
      revenue_account_id: accountIdSchema,
      revenue_category_id: categoryIdSchema,
      ...revenueOptionalFields,
    },
    handler: async (args, { client }) =>
      client.create('revenues/create.php', {
        // client_id is only the access check; revenue_client_id is what is stored
        client_id: args.client_id ?? 0,
        revenue_client_id: args.client_id ?? 0,
        revenue_date: args.revenue_date,
        revenue_amount: args.revenue_amount,
        revenue_account_id: args.revenue_account_id,
        revenue_category_id: args.revenue_category_id,
        revenue_payment_method: args.revenue_payment_method,
        revenue_reference: args.revenue_reference,
        revenue_description: args.revenue_description,
      }),
  }),

  defineTool({
    name: 'itflow_update_revenue',
    title: 'Update Revenue',
    description:
      'Update fields on an ITFlow Revenue. Omitted fields keep their current values. Once cleared on a reconciled statement, its date, amount, and Account cannot be changed. Pass client_id matching its current Client, and optionally revenue_client_id to reassign it.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      revenue_id: revenueIdSchema.describe('ID of the Revenue to update.'),
      client_id: optionalWriteClientIdSchema,
      revenue_client_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('New Client ID to move the Revenue to (0 for none).'),
      revenue_date: isoDateSchema.describe('Updated date the money came in (YYYY-MM-DD).'),
      revenue_amount: amountSchema.optional(),
      revenue_account_id: accountIdSchema
        .optional()
        .describe(
          'ID of the active Account it went into. Changing it also sets the currency to that of the new Account and takes the Revenue out of any deposit it was in.',
        ),
      revenue_category_id: categoryIdSchema.optional(),
      ...revenueOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('revenues/update.php', {
        revenue_id: args.revenue_id,
        client_id: args.client_id ?? 0,
        revenue_client_id: args.revenue_client_id,
        revenue_date: args.revenue_date,
        revenue_amount: args.revenue_amount,
        revenue_account_id: args.revenue_account_id,
        revenue_category_id: args.revenue_category_id,
        revenue_payment_method: args.revenue_payment_method,
        revenue_reference: args.revenue_reference,
        revenue_description: args.revenue_description,
      }),
  }),

  defineTool({
    name: 'itflow_delete_revenue',
    title: 'Delete Revenue',
    description:
      'Permanently delete an ITFlow Revenue (blocked if cleared on a reconciled statement). Irreversible.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      revenue_id: revenueIdSchema.describe('ID of the Revenue to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('revenues/delete.php', {
        revenue_id: args.revenue_id,
        client_id: args.client_id ?? 0,
      }),
  }),
];
