import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  requiredIsoDateSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const contractSharedFields = {
  contract_type: z
    .string()
    .min(1)
    .optional()
    .describe('Contract type key configured in ITFlow (e.g. "managed", "break_fix").'),
  contract_details: z.string().optional().describe('Contract terms / body text.'),
  contract_notes: z.string().optional().describe('Internal notes about the Contract.'),
  contract_contact_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Primary Client Contact ID for the Contract (0 for none).'),
  contract_owner_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Owning ITFlow Agent user ID (0 for none).'),
  contract_template_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Contract template ID (0 for none).'),
  contract_start_date: isoDateSchema.describe('Contract start date (YYYY-MM-DD).'),
  contract_end_date: isoDateSchema.describe('Contract end date (YYYY-MM-DD).'),
  contract_term_months: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Contract term length in months.'),
  contract_auto_renew: z
    .boolean()
    .optional()
    .describe('Whether the Contract auto-renews.'),
  contract_notice_days: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Cancellation notice period in days.'),
  contract_net_terms: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Payment net terms in days.'),
  contract_rate_standard: z
    .number()
    .min(0)
    .optional()
    .describe('Standard hourly billing rate.'),
  contract_rate_after_hours: z
    .number()
    .min(0)
    .optional()
    .describe('After-hours billing rate.'),
  contract_support_hours: z
    .string()
    .optional()
    .describe('Covered support hours schedule description.'),
  contract_sla_low_id: z.number().int().min(0).optional().describe('SLA ID for Low priority Tickets.'),
  contract_sla_medium_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('SLA ID for Medium priority Tickets.'),
  contract_sla_high_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('SLA ID for High priority Tickets.'),
  contract_sla_urgent_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('SLA ID for Urgent priority Tickets.'),
  contract_monthly_hours: z
    .number()
    .min(0)
    .optional()
    .describe('Monthly included support hours allowance.'),
  contract_hours_alert: z
    .number()
    .min(0)
    .optional()
    .describe('Threshold for low prepaid/included hours alert.'),
  contract_unlimited_hours: z
    .boolean()
    .optional()
    .describe('When true, grants unlimited covered support hours.'),
};

export const contractTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_contracts',
    title: 'List Contracts',
    description:
      'List ITFlow Contracts visible to the API Key Agent, optionally filtered by client_id, with limit/offset pagination.',
    module: 'contracts',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('contracts/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_contract',
    title: 'Get Contract',
    description:
      'Fetch a single ITFlow Contract by contract_id, including its prepaid hours summary/blocks and latest signature state.',
    module: 'contracts',
    tier: 'read',
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'contracts/read.php',
        { contract_id: args.contract_id, client_id: args.client_id },
        'Contract',
      ),
  }),

  defineTool({
    name: 'itflow_create_contract',
    title: 'Create Contract',
    description:
      'Create a new ITFlow Contract for a Client (as Draft by default, or Active from its start date). Never sends signature emails.',
    module: 'contracts',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      contract_name: z.string().min(1).describe('Name of the Contract (required).'),
      contract_status: z
        .enum(['Draft', 'Active'])
        .optional()
        .describe('Initial status: Draft (default) or Active.'),
      ...contractSharedFields,
    },
    handler: async (args, { client }) =>
      client.create('contracts/create.php', {
        client_id: args.client_id,
        contract_name: args.contract_name,
        contract_status: args.contract_status,
        contract_type: args.contract_type,
        contract_details: args.contract_details,
        contract_notes: args.contract_notes,
        contract_contact_id: args.contract_contact_id,
        contract_owner_id: args.contract_owner_id,
        contract_template_id: args.contract_template_id,
        contract_start_date: args.contract_start_date,
        contract_end_date: args.contract_end_date,
        contract_term_months: args.contract_term_months,
        contract_auto_renew: toItflowFlag(args.contract_auto_renew),
        contract_notice_days: args.contract_notice_days,
        contract_net_terms: args.contract_net_terms,
        contract_rate_standard: args.contract_rate_standard,
        contract_rate_after_hours: args.contract_rate_after_hours,
        contract_support_hours: args.contract_support_hours,
        contract_sla_low_id: args.contract_sla_low_id,
        contract_sla_medium_id: args.contract_sla_medium_id,
        contract_sla_high_id: args.contract_sla_high_id,
        contract_sla_urgent_id: args.contract_sla_urgent_id,
        contract_monthly_hours: args.contract_monthly_hours,
        contract_hours_alert: args.contract_hours_alert,
        contract_unlimited_hours: toItflowFlag(args.contract_unlimited_hours),
      }),
  }),

  defineTool({
    name: 'itflow_update_contract',
    title: 'Update Contract',
    description:
      'Update fields on an ITFlow Contract. Omitted fields keep their current values. Changing wording on a Contract out for signature withdraws the pending request.',
    module: 'contracts',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract to update.'),
      client_id: optionalWriteClientIdSchema,
      contract_name: z.string().min(1).optional().describe('Updated Contract name.'),
      ...contractSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/update.php', {
        contract_id: args.contract_id,
        client_id: args.client_id,
        contract_name: args.contract_name,
        contract_type: args.contract_type,
        contract_details: args.contract_details,
        contract_notes: args.contract_notes,
        contract_contact_id: args.contract_contact_id,
        contract_owner_id: args.contract_owner_id,
        contract_template_id: args.contract_template_id,
        contract_start_date: args.contract_start_date,
        contract_end_date: args.contract_end_date,
        contract_term_months: args.contract_term_months,
        contract_auto_renew: toItflowFlag(args.contract_auto_renew),
        contract_notice_days: args.contract_notice_days,
        contract_net_terms: args.contract_net_terms,
        contract_rate_standard: args.contract_rate_standard,
        contract_rate_after_hours: args.contract_rate_after_hours,
        contract_support_hours: args.contract_support_hours,
        contract_sla_low_id: args.contract_sla_low_id,
        contract_sla_medium_id: args.contract_sla_medium_id,
        contract_sla_high_id: args.contract_sla_high_id,
        contract_sla_urgent_id: args.contract_sla_urgent_id,
        contract_monthly_hours: args.contract_monthly_hours,
        contract_hours_alert: args.contract_hours_alert,
        contract_unlimited_hours: toItflowFlag(args.contract_unlimited_hours),
      }),
  }),

  defineTool({
    name: 'itflow_activate_contract',
    title: 'Activate Contract',
    description:
      'Activate a Draft ITFlow Contract starting from start_date (starts its linked Recurring Invoice if present).',
    module: 'contracts',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Draft Contract to activate.'),
      start_date: requiredIsoDateSchema.describe('Effective start date (YYYY-MM-DD).'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/activate.php', {
        contract_id: args.contract_id,
        start_date: args.start_date,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_renew_contract',
    title: 'Renew Contract',
    description:
      'Renew an ITFlow Contract to a new future end_date after its current end date (resumes a stopped linked Recurring Invoice).',
    module: 'contracts',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract to renew.'),
      end_date: requiredIsoDateSchema.describe(
        'New end date (YYYY-MM-DD, after current end date and not in the past).',
      ),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/renew.php', {
        contract_id: args.contract_id,
        end_date: args.end_date,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_cancel_contract',
    title: 'Cancel Contract',
    description:
      'Cancel an Active ITFlow Contract effective after last_day (stops its linked Recurring Invoice after that day and withdraws any pending signing request).',
    module: 'contracts',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Active Contract to cancel.'),
      last_day: requiredIsoDateSchema.describe(
        'Last day the Contract remains in force (YYYY-MM-DD, not before its start date).',
      ),
      reason: z.string().max(255).optional().describe('Optional cancellation reason.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/cancel.php', {
        contract_id: args.contract_id,
        last_day: args.last_day,
        reason: args.reason,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_send_contract_for_signature',
    title: 'Send Contract for Signature',
    description:
      'External Action: Email a signing request link for an ITFlow Contract to a Client Contact or custom signer (to_name + to_email), or resend an existing waiting signing request via contract_signature_id.',
    module: 'contracts',
    tier: 'external',
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract to send for signature.'),
      client_id: optionalWriteClientIdSchema,
      contact_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Client Contact ID to email the signing link to.'),
      to_name: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe('Signer full name (required with to_email when contact_id is not given).'),
      to_email: z
        .string()
        .email()
        .max(255)
        .optional()
        .describe('Signer email address (required with to_name when contact_id is not given).'),
      note: z
        .string()
        .max(2000)
        .optional()
        .describe('Optional note included in the signature email.'),
      contract_signature_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Existing pending signing request ID to resend its link instead of creating a new request.'),
    },
    handler: async (args, { client }) => {
      const hasResend = args.contract_signature_id !== undefined;
      const hasContact = args.contact_id !== undefined;
      const hasCustom = args.to_name !== undefined && args.to_email !== undefined;
      if (!hasResend && !hasContact && !hasCustom) {
        throw new Error(
          'Provide contract_signature_id (to resend), contact_id, or both to_name and to_email.',
        );
      }
      return client.mutate('contracts/send.php', {
        contract_id: args.contract_id,
        client_id: args.client_id,
        contact_id: args.contact_id,
        to_name: args.to_name,
        to_email: args.to_email,
        note: args.note,
        contract_signature_id: args.contract_signature_id,
      });
    },
  }),

  defineTool({
    name: 'itflow_withdraw_contract_signature',
    title: 'Withdraw Contract Signature Request',
    description:
      'Withdraw a pending Contract signing request so its signing link can no longer be used.',
    module: 'contracts',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract.'),
      contract_signature_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the pending signing request to withdraw.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/withdraw.php', {
        contract_id: args.contract_id,
        contract_signature_id: args.contract_signature_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_link_contract_recurring_invoice',
    title: 'Link Contract Recurring Invoice',
    description:
      'Link an existing Recurring Invoice to a Contract (via recurring_invoice_id), or create and link a new Recurring Invoice (via item_name and amount).',
    module: 'contracts',
    tier: 'write',
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract to bill.'),
      client_id: optionalWriteClientIdSchema,
      recurring_invoice_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Existing unlinked Recurring Invoice ID belonging to the Client.'),
      item_name: z
        .string()
        .min(1)
        .optional()
        .describe('Line item name when creating a new Recurring Invoice.'),
      amount: z
        .number()
        .min(0)
        .optional()
        .describe('Line item amount when creating a new Recurring Invoice.'),
      frequency: z
        .enum(['month', 'quarter', 'year'])
        .optional()
        .describe('Billing frequency for a new Recurring Invoice (default month).'),
      start: isoDateSchema.describe('First invoice date (YYYY-MM-DD) for a new Recurring Invoice.'),
      description: z.string().optional().describe('Optional line description.'),
      tax_id: z
        .union([z.number().int().min(0), z.literal('default')])
        .optional()
        .describe('Optional Tax ID (0 for none, or "default").'),
      category: z.number().int().min(0).optional().describe('Optional income category ID.'),
    },
    handler: async (args, { client }) => {
      if (
        args.recurring_invoice_id === undefined &&
        (args.item_name === undefined || args.amount === undefined)
      ) {
        throw new Error(
          'Provide recurring_invoice_id to link an existing Recurring Invoice, or both item_name and amount to create one.',
        );
      }
      return client.mutate('contracts/recurring.php', {
        contract_id: args.contract_id,
        client_id: args.client_id,
        recurring_invoice_id: args.recurring_invoice_id,
        item_name: args.item_name,
        amount: args.amount,
        frequency: args.frequency,
        start: args.start,
        description: args.description,
        tax_id: args.tax_id,
        category: args.category,
      });
    },
  }),

  defineTool({
    name: 'itflow_unlink_contract_recurring_invoice',
    title: 'Unlink Contract Recurring Invoice',
    description:
      'Unlink the Recurring Invoice currently attached to a Contract (the Recurring Invoice remains as-is).',
    module: 'contracts',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract to unlink.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/unlink.php', {
        contract_id: args.contract_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_draw_contract_hours',
    title: 'Draw Contract Prepaid Hours',
    description:
      'Draw time from completed Tickets waiting to bill against a Client Contract prepaid hours (optionally limited to a single ticket_id).',
    module: 'contracts',
    tier: 'write',
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract.'),
      ticket_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Optional specific Ticket ID to draw hours for.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/draw.php', {
        contract_id: args.contract_id,
        ticket_id: args.ticket_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_put_back_contract_hours',
    title: 'Put Back Contract Prepaid Hours',
    description:
      'Return a Ticket drawn prepaid hours back to the Contract so the Ticket time is billable normally again (blocked once the Ticket is invoiced).',
    module: 'contracts',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract.'),
      ticket_id: z.number().int().min(1).describe('ID of the Ticket whose hours to return.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/put_back.php', {
        contract_id: args.contract_id,
        ticket_id: args.ticket_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_contract',
    title: 'Delete Contract',
    description:
      'Permanently delete an ITFlow Contract (blocked if prepaid hours were drawn or the Contract was signed by both parties). Irreversible.',
    module: 'contracts',
    tier: 'destructive',
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contracts/delete.php', {
        contract_id: args.contract_id,
        client_id: args.client_id,
      }),
  }),
];
