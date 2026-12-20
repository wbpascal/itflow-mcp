import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  requiredIsoDateSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const expenseAccountSchema = z
  .union([z.number().int().min(1), z.literal('personal')])
  .describe(
    'Account ID the Expense was paid from, or "personal" (with expense_paid_by) if paid personally by an Agent.',
  );

const expenseOptionalFields = {
  expense_paid_by: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Agent user ID who paid personally (required when expense_account_id is "personal").'),
  expense_payment_method: z.string().optional().describe('Payment method used for the Expense.'),
  expense_reference: z.string().optional().describe('Receipt number, invoice number, or reference.'),
  expense_description: z.string().optional().describe('Description of the Expense.'),
  expense_billable: z
    .boolean()
    .optional()
    .describe('Whether the Expense is billable to the Client.'),
  expense_markup: z.number().min(0).optional().describe('Markup percentage when billing to the Client.'),
  expense_tax_id: z.number().int().min(0).optional().describe('Tax ID applied to the Expense.'),
  expense_tax_amount: z.number().min(0).optional().describe('Explicit tax amount for the Expense.'),
};

export const expenseTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_expenses',
    title: 'List Expenses',
    description:
      'List ITFlow Expenses visible to the API Key Agent, optionally filtered by client_id (0 for company overhead).',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('expenses/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_expense',
    title: 'Get Expense',
    description: 'Fetch a single ITFlow Expense by expense_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      expense_id: z.number().int().min(1).describe('ID of the Expense to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'expenses/read.php',
        { expense_id: args.expense_id, client_id: args.client_id },
        'Expense',
      ),
  }),

  defineTool({
    name: 'itflow_create_expense',
    title: 'Create Expense',
    description:
      'Record a new ITFlow Expense (or refund via expense_refund_of_id) for company overhead (client_id 0/omitted) or a Client.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      expense_date: requiredIsoDateSchema.describe('Expense date (YYYY-MM-DD, required).'),
      expense_amount: z.number().describe('Expense amount (required).'),
      expense_vendor_id: z.number().int().min(1).describe('Vendor ID (required).'),
      expense_category_id: z.number().int().min(1).describe('Expense category ID (required).'),
      expense_account_id: expenseAccountSchema,
      ...expenseOptionalFields,
      expense_refund_of_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Original Expense ID when recording a refund.'),
    },
    handler: async (args, { client }) =>
      client.create('expenses/create.php', {
        client_id: args.client_id ?? 0,
        expense_date: args.expense_date,
        expense_amount: args.expense_amount,
        expense_vendor_id: args.expense_vendor_id,
        expense_category_id: args.expense_category_id,
        expense_account_id: args.expense_account_id,
        expense_paid_by: args.expense_paid_by,
        expense_payment_method: args.expense_payment_method,
        expense_reference: args.expense_reference,
        expense_description: args.expense_description,
        expense_billable: toItflowFlag(args.expense_billable),
        expense_markup: args.expense_markup,
        expense_tax_id: args.expense_tax_id,
        expense_tax_amount: args.expense_tax_amount,
        expense_refund_of_id: args.expense_refund_of_id,
      }),
  }),

  defineTool({
    name: 'itflow_update_expense',
    title: 'Update Expense',
    description:
      'Update fields on an existing ITFlow Expense. Pass client_id matching its current Client (0/omitted for overhead), and optionally expense_client_id to reassign it.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      expense_id: z.number().int().min(1).describe('ID of the Expense to update.'),
      client_id: optionalWriteClientIdSchema,
      expense_client_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('New Client ID to move the Expense to (0 for overhead).'),
      expense_date: isoDateSchema.describe('Updated Expense date (YYYY-MM-DD).'),
      expense_amount: z.number().optional().describe('Updated Expense amount.'),
      expense_vendor_id: z.number().int().min(1).optional().describe('Updated Vendor ID.'),
      expense_category_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Updated Expense category ID.'),
      expense_account_id: expenseAccountSchema.optional(),
      ...expenseOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('expenses/update.php', {
        expense_id: args.expense_id,
        client_id: args.client_id ?? 0,
        expense_client_id: args.expense_client_id,
        expense_date: args.expense_date,
        expense_amount: args.expense_amount,
        expense_vendor_id: args.expense_vendor_id,
        expense_category_id: args.expense_category_id,
        expense_account_id: args.expense_account_id,
        expense_paid_by: args.expense_paid_by,
        expense_payment_method: args.expense_payment_method,
        expense_reference: args.expense_reference,
        expense_description: args.expense_description,
        expense_billable: toItflowFlag(args.expense_billable),
        expense_markup: args.expense_markup,
        expense_tax_id: args.expense_tax_id,
        expense_tax_amount: args.expense_tax_amount,
      }),
  }),

  defineTool({
    name: 'itflow_delete_expense',
    title: 'Delete Expense',
    description:
      'Permanently delete an ITFlow Expense and its receipt (blocked for transfer legs, reimbursed Expenses, or reconciled items). Irreversible.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      expense_id: z.number().int().min(1).describe('ID of the Expense to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('expenses/delete.php', {
        expense_id: args.expense_id,
        client_id: args.client_id ?? 0,
      }),
  }),
];
