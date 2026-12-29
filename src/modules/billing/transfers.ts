import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  paginationSchema,
  requiredIsoDateSchema,
  type ToolDefinition,
} from '../../tooling.js';

const transferIdSchema = z.number().int().min(1);

const amountSchema = z
  .number()
  .positive()
  .describe('Amount moved (must be > 0), in the currency of the Account it came out of.');
const fromAccountIdSchema = z
  .number()
  .int()
  .min(1)
  .describe('ID of the active Account the money came out of.');
const toAccountIdSchema = z
  .number()
  .int()
  .min(1)
  .describe('ID of the active Account the money went into (must differ from the source Account).');

const transferOptionalFields = {
  transfer_method: z
    .string()
    .optional()
    .describe('Exact name of a payment method configured in ITFlow (empty string for none).'),
  transfer_notes: z.string().optional().describe('Notes on the Transfer (empty string clears them).'),
};

export const transferTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_transfers',
    title: 'List Transfers',
    description:
      'List ITFlow Transfers of money between your own Accounts, newest first, optionally only those out of or into one Account. Transfers do not belong to a Client.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      account_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Optional Account ID to list only Transfers out of or into it.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('transfers/read.php', {
        account_id: args.account_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_transfer',
    title: 'Get Transfer',
    description: 'Fetch a single ITFlow Transfer by transfer_id, with both its Accounts.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      transfer_id: transferIdSchema.describe('ID of the Transfer to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('transfers/read.php', { transfer_id: args.transfer_id }, 'Transfer'),
  }),

  defineTool({
    name: 'itflow_create_transfer',
    title: 'Create Transfer',
    description:
      'Record money moved between two of your own ITFlow Accounts (bookkeeping only; moves no real money). Takes no client_id, and ITFlow refuses it for Client-restricted API Keys. ITFlow then treats Payments and Revenues waiting for deposit in the source Account up to that date as already moved.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      transfer_date: requiredIsoDateSchema.describe('Date the money moved (YYYY-MM-DD).'),
      transfer_amount: amountSchema,
      transfer_from_account_id: fromAccountIdSchema,
      transfer_to_account_id: toAccountIdSchema,
      ...transferOptionalFields,
    },
    handler: async (args, { client }) =>
      client.create('transfers/create.php', {
        transfer_date: args.transfer_date,
        transfer_amount: args.transfer_amount,
        transfer_from_account_id: args.transfer_from_account_id,
        transfer_to_account_id: args.transfer_to_account_id,
        transfer_method: args.transfer_method,
        transfer_notes: args.transfer_notes,
      }),
  }),

  defineTool({
    name: 'itflow_update_transfer',
    title: 'Update Transfer',
    description:
      'Update fields on an ITFlow Transfer. Omitted fields keep their current values. Once either side is cleared on a reconciled statement, the date, the amount, and the Account of that side cannot be changed. Takes no client_id, and ITFlow refuses it for Client-restricted API Keys.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      transfer_id: transferIdSchema.describe('ID of the Transfer to update.'),
      transfer_date: isoDateSchema.describe('Updated date the money moved (YYYY-MM-DD).'),
      transfer_amount: amountSchema.optional(),
      transfer_from_account_id: fromAccountIdSchema
        .optional()
        .describe(
          'ID of the active Account the money came out of. Changing it releases any Payments and Revenues the Transfer carried as a deposit.',
        ),
      transfer_to_account_id: toAccountIdSchema.optional(),
      ...transferOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('transfers/update.php', {
        transfer_id: args.transfer_id,
        transfer_date: args.transfer_date,
        transfer_amount: args.transfer_amount,
        transfer_from_account_id: args.transfer_from_account_id,
        transfer_to_account_id: args.transfer_to_account_id,
        transfer_method: args.transfer_method,
        transfer_notes: args.transfer_notes,
      }),
  }),

  defineTool({
    name: 'itflow_delete_transfer',
    title: 'Delete Transfer',
    description:
      'Permanently delete an ITFlow Transfer, both its sides (blocked if either is cleared on a reconciled statement). Payments and Revenues it carried as a deposit are kept and wait to be deposited again. Takes no client_id, and ITFlow refuses it for Client-restricted API Keys. Irreversible.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      transfer_id: transferIdSchema.describe('ID of the Transfer to permanently delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('transfers/delete.php', { transfer_id: args.transfer_id }),
  }),
];
