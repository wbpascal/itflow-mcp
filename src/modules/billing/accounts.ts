import { z } from 'zod';
import {
  defineTool,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const accountTypeSchema = z
  .number()
  .int()
  .min(1)
  .max(6)
  .describe(
    'Account type: 1 Checking, 2 Savings, 3 Credit card, 4 Cash, 5 Payment processor, or 6 Other.',
  );

const accountOptionalFields = {
  account_currency_code: z
    .string()
    .length(3)
    .optional()
    .describe('3-letter ISO currency code (e.g. USD, EUR; defaults to company currency).'),
  opening_balance: z
    .number()
    .optional()
    .describe('Opening balance (negative for credit card balance owed).'),
  account_description: z.string().optional().describe('Account description.'),
  account_notes: z.string().optional().describe('Internal notes for the Account.'),
};

export const accountTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_accounts',
    title: 'List Accounts',
    description:
      'List ITFlow financial Accounts (bank, card, cash, processor) with current calculated balances, optionally including archived Accounts.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      archived: z
        .boolean()
        .optional()
        .describe('When true, include archived Accounts in results.'),
    },
    handler: async (args, { client }) =>
      client.list('accounts/read.php', {
        archived: toItflowFlag(args.archived),
      }),
  }),

  defineTool({
    name: 'itflow_get_account',
    title: 'Get Account',
    description: 'Fetch a single ITFlow financial Account (active or archived) by account_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      account_id: z.number().int().min(1).describe('ID of the Account to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('accounts/read.php', { account_id: args.account_id }, 'Account'),
  }),

  defineTool({
    name: 'itflow_create_account',
    title: 'Create Account',
    description: 'Create a new ITFlow financial Account.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      account_name: z.string().min(1).describe('Unique Account name (required).'),
      account_type: accountTypeSchema,
      ...accountOptionalFields,
    },
    handler: async (args, { client }) =>
      client.create('accounts/create.php', {
        account_name: args.account_name,
        account_type: args.account_type,
        account_currency_code: args.account_currency_code,
        opening_balance: args.opening_balance,
        account_description: args.account_description,
        account_notes: args.account_notes,
      }),
  }),

  defineTool({
    name: 'itflow_update_account',
    title: 'Update Account',
    description:
      'Update fields on an ITFlow financial Account. Omitted fields keep their current values.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      account_id: z.number().int().min(1).describe('ID of the Account to update.'),
      account_name: z.string().min(1).optional().describe('Updated Account name.'),
      account_type: accountTypeSchema.optional(),
      ...accountOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('accounts/update.php', {
        account_id: args.account_id,
        account_name: args.account_name,
        account_type: args.account_type,
        account_currency_code: args.account_currency_code,
        opening_balance: args.opening_balance,
        account_description: args.account_description,
        account_notes: args.account_notes,
      }),
  }),

  defineTool({
    name: 'itflow_archive_account',
    title: 'Archive Account',
    description:
      'Archive an active ITFlow financial Account while keeping its money and history (reversible via itflow_unarchive_account).',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      account_id: z.number().int().min(1).describe('ID of the Account to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('accounts/archive.php', {
        account_id: args.account_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_account',
    title: 'Unarchive Account',
    description: 'Restore an archived ITFlow financial Account.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      account_id: z.number().int().min(1).describe('ID of the Account to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('accounts/unarchive.php', {
        account_id: args.account_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_account',
    title: 'Delete Account',
    description:
      'Permanently delete an ITFlow financial Account that has no transactions or history. Irreversible.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      account_id: z.number().int().min(1).describe('ID of the Account to permanently delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('accounts/delete.php', {
        account_id: args.account_id,
      }),
  }),
];
