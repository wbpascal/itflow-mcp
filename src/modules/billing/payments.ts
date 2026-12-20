import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  type ToolDefinition,
} from '../../tooling.js';

const createPaymentInputSchema = {
  invoice_id: z.number().int().min(1).describe('ID of the sent Invoice being paid.'),
  client_id: optionalWriteClientIdSchema,
  amount: z
    .number()
    .positive()
    .optional()
    .describe('Payment amount (omit to pay the full remaining balance).'),
  date: isoDateSchema.describe('Payment date (YYYY-MM-DD; defaults to today).'),
  account_id: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Account ID receiving the payment (omit to use the default payment Account).'),
  payment_method: z
    .string()
    .min(1)
    .optional()
    .describe('Payment method configured in ITFlow (omit to use the default).'),
  reference: z
    .string()
    .max(200)
    .optional()
    .describe('Optional reference such as a check number or transaction ID.'),
};

export const paymentTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_payments',
    title: 'List Payments',
    description:
      'List ITFlow Invoice Payments visible to the API Key Agent, optionally filtered by invoice_id or client_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      invoice_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Filter Payments to a single Invoice ID.'),
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('payments/read.php', {
        invoice_id: args.invoice_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_payment',
    title: 'Get Payment',
    description: 'Fetch a single ITFlow Payment by payment_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      payment_id: z.number().int().min(1).describe('ID of the Payment to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'payments/read.php',
        { payment_id: args.payment_id, client_id: args.client_id },
        'Payment',
      ),
  }),

  defineTool({
    name: 'itflow_create_payment',
    title: 'Create Payment',
    description:
      'Record a Payment against a sent ITFlow Invoice without emailing a receipt to the Client (explicitly sets email_receipt=0).',
    module: 'billing',
    tier: 'write',
    inputSchema: createPaymentInputSchema,
    handler: async (args, { client }) =>
      client.create('payments/create.php', {
        invoice_id: args.invoice_id,
        client_id: args.client_id,
        amount: args.amount,
        date: args.date,
        account_id: args.account_id,
        payment_method: args.payment_method,
        reference: args.reference,
        email_receipt: 0,
      }),
  }),

  defineTool({
    name: 'itflow_create_payment_and_send_receipt',
    title: 'Create Payment and Send Receipt',
    description:
      'External Action: Record a Payment against a sent ITFlow Invoice and email the payment receipt to the Client primary and billing Contacts.',
    module: 'billing',
    tier: 'external',
    inputSchema: createPaymentInputSchema,
    handler: async (args, { client }) =>
      client.create('payments/create.php', {
        invoice_id: args.invoice_id,
        client_id: args.client_id,
        amount: args.amount,
        date: args.date,
        account_id: args.account_id,
        payment_method: args.payment_method,
        reference: args.reference,
        email_receipt: 1,
      }),
  }),

  defineTool({
    name: 'itflow_update_payment',
    title: 'Update Payment',
    description:
      'Update fields on an ITFlow Payment (date, amount, account_id, payment_method, reference) and recalculate the Invoice status.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      payment_id: z.number().int().min(1).describe('ID of the Payment to update.'),
      client_id: optionalWriteClientIdSchema,
      date: isoDateSchema.describe('Updated Payment date (YYYY-MM-DD).'),
      amount: z.number().positive().optional().describe('Updated Payment amount (> 0).'),
      account_id: z.number().int().min(1).optional().describe('Updated Account ID.'),
      payment_method: z.string().min(1).optional().describe('Updated payment method.'),
      reference: z.string().max(200).optional().describe('Updated Payment reference.'),
    },
    handler: async (args, { client }) => {
      if (
        args.date === undefined &&
        args.amount === undefined &&
        args.account_id === undefined &&
        args.payment_method === undefined &&
        args.reference === undefined
      ) {
        throw new Error(
          'Provide at least one field to update: date, amount, account_id, payment_method, or reference.',
        );
      }
      return client.mutate('payments/update.php', {
        payment_id: args.payment_id,
        client_id: args.client_id,
        date: args.date,
        amount: args.amount,
        account_id: args.account_id,
        payment_method: args.payment_method,
        reference: args.reference,
      });
    },
  }),

  defineTool({
    name: 'itflow_send_payment_receipt',
    title: 'Send Payment Receipt',
    description:
      'External Action: Email a payment receipt for an existing Payment to the Client primary and billing Contacts.',
    module: 'billing',
    tier: 'external',
    inputSchema: {
      payment_id: z.number().int().min(1).describe('ID of the Payment whose receipt to email.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('payments/send.php', {
        payment_id: args.payment_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_payment',
    title: 'Delete Payment',
    description:
      'Permanently delete an ITFlow Payment (blocked if cleared on a reconciled statement). Does not issue a gateway refund.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      payment_id: z.number().int().min(1).describe('ID of the Payment to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('payments/delete.php', {
        payment_id: args.payment_id,
        client_id: args.client_id,
      }),
  }),
];
