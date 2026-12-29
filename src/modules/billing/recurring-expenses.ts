import { z } from 'zod';
import {
  defineTool,
  isoDateOrEmptySchema,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  requiredIsoDateSchema,
  type ToolDefinition,
} from '../../tooling.js';
import { billingFrequencySchema } from './shared.js';

const recurringExpenseIdSchema = z.number().int().min(1);

const vendorIdSchema = z
  .number()
  .int()
  .min(1)
  .describe("Vendor ID. Must be one of your company's own active Vendors, not a Client's.");
const amountSchema = z
  .number()
  .positive()
  .describe('Amount of each run (must be > 0), including any tax.');
const frequencySchema = billingFrequencySchema
  .unwrap()
  .describe('How often it runs: month, quarter, or year.');
const accountIdSchema = z.number().int().min(1).describe('ID of the active Account it is paid from.');
const categoryIdSchema = z.number().int().min(1).describe('ID of an active Expense category.');

const sharedFields = {
  recurring_expense_billing: z
    .enum(['bill', 'covered', 'none'])
    .optional()
    .describe(
      'How the Client pays for it: "bill" marks each recorded Expense billable at the markup, "covered" means one of the Client\'s Recurring Invoices (recurring_expense_recurring_invoice_id) covers it, "none" for neither. "bill" and "covered" need a Client.',
    ),
  recurring_expense_markup: z
    .number()
    .min(0)
    .max(1000)
    .optional()
    .describe('Markup percentage (0 to 1000) used with "bill".'),
  recurring_expense_recurring_invoice_id: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "ID of the Client's Recurring Invoice that covers it. ITFlow ignores it unless billing is \"covered\".",
    ),
  recurring_expense_tax_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'Tax ID for the tax included in the amount (0 for none). Sent without recurring_expense_tax_amount, ITFlow works the tax out from the rate.',
    ),
  recurring_expense_tax_amount: z
    .number()
    .min(0)
    .optional()
    .describe(
      'Tax included in the amount (must be less than the amount). Sent without recurring_expense_tax_id, ITFlow clears the tax rate, so send both.',
    ),
  recurring_expense_payment_method: z
    .string()
    .optional()
    .describe(
      'Exact name of a payment method configured in ITFlow for money going out (empty string for none).',
    ),
  recurring_expense_reference: z
    .string()
    .max(255)
    .optional()
    .describe('Reference copied onto each recorded Expense (empty string clears it).'),
  recurring_expense_description: z
    .string()
    .optional()
    .describe('Description copied onto each recorded Expense (empty string clears it).'),
};

type SharedArgs = z.infer<z.ZodObject<typeof sharedFields>>;

function sharedBody(args: SharedArgs) {
  return {
    recurring_expense_billing: args.recurring_expense_billing,
    recurring_expense_markup: args.recurring_expense_markup,
    recurring_expense_recurring_invoice_id: args.recurring_expense_recurring_invoice_id,
    recurring_expense_tax_id: args.recurring_expense_tax_id,
    recurring_expense_tax_amount: args.recurring_expense_tax_amount,
    recurring_expense_payment_method: args.recurring_expense_payment_method,
    recurring_expense_reference: args.recurring_expense_reference,
    recurring_expense_description: args.recurring_expense_description,
  };
}

// ITFlow silently drops the billing of a Recurring Expense that has no Client
function requireClientForBilling(billing: SharedArgs['recurring_expense_billing'], clientId: number) {
  if (clientId === 0 && (billing === 'bill' || billing === 'covered')) {
    throw new Error(`recurring_expense_billing "${billing}" requires a Client.`);
  }
}

export const recurringExpenseTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_recurring_expenses',
    title: 'List Recurring Expenses',
    description:
      'List ITFlow Recurring Expenses by next run date, optionally filtered by client_id (0 for company overhead). recurring_expense_status is 1 when running and 0 when paused or ended.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('recurring_expenses/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_recurring_expense',
    title: 'Get Recurring Expense',
    description: 'Fetch a single ITFlow Recurring Expense by recurring_expense_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      recurring_expense_id: recurringExpenseIdSchema.describe(
        'ID of the Recurring Expense to fetch.',
      ),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'recurring_expenses/read.php',
        { recurring_expense_id: args.recurring_expense_id, client_id: args.client_id },
        'Recurring Expense',
      ),
  }),

  defineTool({
    name: 'itflow_create_recurring_expense',
    title: 'Create Recurring Expense',
    description:
      'Schedule an ITFlow Expense that repeats, for company overhead (client_id 0/omitted) or a Client. Records nothing immediately; the ITFlow nightly run records an Expense on each due date, including dates missed by up to 7 days.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      client_id: optionalWriteClientIdSchema.describe(
        'Client ID the Recurring Expense is for (0 or omitted for company overhead; required for Client-restricted API Keys).',
      ),
      recurring_expense_vendor_id: vendorIdSchema,
      recurring_expense_amount: amountSchema,
      recurring_expense_frequency: frequencySchema,
      recurring_expense_next_date: requiredIsoDateSchema.describe(
        'First run date (YYYY-MM-DD). Later runs keep to its day of the month.',
      ),
      recurring_expense_end_date: isoDateSchema.describe(
        'Last day it may run (YYYY-MM-DD, not before the first run; omit to run indefinitely).',
      ),
      recurring_expense_account_id: accountIdSchema,
      recurring_expense_category_id: categoryIdSchema,
      ...sharedFields,
    },
    handler: async (args, { client }) => {
      const clientId = args.client_id ?? 0;
      requireClientForBilling(args.recurring_expense_billing, clientId);
      if (
        (args.recurring_expense_billing === 'covered') !==
        (args.recurring_expense_recurring_invoice_id !== undefined)
      ) {
        throw new Error(
          'Provide recurring_expense_billing "covered" and recurring_expense_recurring_invoice_id together.',
        );
      }
      return client.create('recurring_expenses/create.php', {
        // client_id is only the access check; recurring_expense_client_id is what is stored
        client_id: clientId,
        recurring_expense_client_id: clientId,
        recurring_expense_vendor_id: args.recurring_expense_vendor_id,
        recurring_expense_amount: args.recurring_expense_amount,
        recurring_expense_frequency: args.recurring_expense_frequency,
        recurring_expense_next_date: args.recurring_expense_next_date,
        recurring_expense_end_date: args.recurring_expense_end_date,
        recurring_expense_account_id: args.recurring_expense_account_id,
        recurring_expense_category_id: args.recurring_expense_category_id,
        ...sharedBody(args),
      });
    },
  }),

  defineTool({
    name: 'itflow_update_recurring_expense',
    title: 'Update Recurring Expense',
    description:
      'Update fields on an ITFlow Recurring Expense. Omitted fields keep their current values, including the tax amount when only the amount changes. Expenses already recorded are not changed. Pass client_id matching its current Client, and optionally recurring_expense_client_id to reassign it.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      recurring_expense_id: recurringExpenseIdSchema.describe(
        'ID of the Recurring Expense to update.',
      ),
      client_id: optionalWriteClientIdSchema,
      recurring_expense_client_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          'New Client ID to move the Recurring Expense to (0 for company overhead, which also clears its billing).',
        ),
      recurring_expense_vendor_id: vendorIdSchema.optional(),
      recurring_expense_amount: amountSchema.optional(),
      recurring_expense_frequency: frequencySchema.optional(),
      recurring_expense_next_date: isoDateSchema.describe(
        'Next run date (YYYY-MM-DD). Moving it changes the day of the month later runs keep to; moving it back over a recorded run records that run again.',
      ),
      recurring_expense_end_date: isoDateOrEmptySchema.describe(
        'Last day it may run (YYYY-MM-DD, or empty string for no end). A date before the next run ends it; moving the date past the next run, or clearing it, restarts an ended one.',
      ),
      recurring_expense_account_id: accountIdSchema.optional(),
      recurring_expense_category_id: categoryIdSchema.optional(),
      ...sharedFields,
    },
    handler: async (args, { client }) => {
      if (args.recurring_expense_client_id !== undefined) {
        requireClientForBilling(args.recurring_expense_billing, args.recurring_expense_client_id);
      }
      return client.mutate('recurring_expenses/update.php', {
        recurring_expense_id: args.recurring_expense_id,
        client_id: args.client_id ?? 0,
        recurring_expense_client_id: args.recurring_expense_client_id,
        recurring_expense_vendor_id: args.recurring_expense_vendor_id,
        recurring_expense_amount: args.recurring_expense_amount,
        recurring_expense_frequency: args.recurring_expense_frequency,
        recurring_expense_next_date: args.recurring_expense_next_date,
        recurring_expense_end_date: args.recurring_expense_end_date,
        recurring_expense_account_id: args.recurring_expense_account_id,
        recurring_expense_category_id: args.recurring_expense_category_id,
        ...sharedBody(args),
      });
    },
  }),

  defineTool({
    name: 'itflow_set_recurring_expense_status',
    title: 'Set Recurring Expense Status',
    description:
      'Pause or resume (activate) an ITFlow Recurring Expense. One that has ended cannot be resumed until its end date is changed. Returns a message when the next run date is already well past, meaning missed runs must be recorded or moved on.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      recurring_expense_id: recurringExpenseIdSchema.describe(
        'ID of the Recurring Expense to pause or resume.',
      ),
      client_id: optionalWriteClientIdSchema,
      status: z
        .enum(['active', 'paused'])
        .describe('Target status: "active" to resume or "paused" to pause.'),
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_expenses/status.php', {
        recurring_expense_id: args.recurring_expense_id,
        client_id: args.client_id ?? 0,
        status: args.status === 'active' ? 1 : 0,
      }),
  }),

  defineTool({
    name: 'itflow_record_recurring_expense_now',
    title: 'Record Recurring Expense Now',
    description:
      'Record the next run of an ITFlow Recurring Expense as an Expense immediately, even when paused, and move the schedule on one period. NOT safe to repeat without run: each call records another Expense. Pass run (the current recurring_expense_next_date) so that a repeat is refused instead of double-booked. Returns expense_id and next_date (null once it has ended).',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      recurring_expense_id: recurringExpenseIdSchema.describe(
        'ID of the Recurring Expense to record.',
      ),
      client_id: optionalWriteClientIdSchema,
      run: isoDateSchema.describe(
        'Run date to record (YYYY-MM-DD). Must equal the current recurring_expense_next_date, otherwise ITFlow refuses and records nothing. Recommended.',
      ),
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_expenses/record.php', {
        recurring_expense_id: args.recurring_expense_id,
        client_id: args.client_id ?? 0,
        run: args.run,
      }),
  }),

  defineTool({
    name: 'itflow_move_on_recurring_expense',
    title: 'Move On Recurring Expense',
    description:
      'Skip the missed runs of an ITFlow Recurring Expense without recording them, moving its next run to the first scheduled date that is today or later. Changes nothing when no run was missed; ends it when that date is past its end date. Returns next_date.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      recurring_expense_id: recurringExpenseIdSchema.describe(
        'ID of the Recurring Expense to move on.',
      ),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_expenses/move_on.php', {
        recurring_expense_id: args.recurring_expense_id,
        client_id: args.client_id ?? 0,
      }),
  }),

  defineTool({
    name: 'itflow_delete_recurring_expense',
    title: 'Delete Recurring Expense',
    description:
      'Permanently delete an ITFlow Recurring Expense. Expenses it already recorded are kept, but unlinked from it. Irreversible.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      recurring_expense_id: recurringExpenseIdSchema.describe(
        'ID of the Recurring Expense to permanently delete.',
      ),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_expenses/delete.php', {
        recurring_expense_id: args.recurring_expense_id,
        client_id: args.client_id ?? 0,
      }),
  }),
];
