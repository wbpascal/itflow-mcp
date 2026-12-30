import { z } from 'zod';
import type { ItflowRecord } from '../../client.js';
import { listNewestFirst, MAX_SCANNED_RECORDS } from '../../scan.js';
import {
  defineTool,
  omitFields,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const ticketPrioritySchema = z
  .enum(['Low', 'Medium', 'High', 'Urgent'])
  .optional()
  .describe('Ticket priority (Low, Medium, High, or Urgent; defaults to Medium).');

const ticketSharedFields = {
  ticket_details: z
    .string()
    .optional()
    .describe('Ticket body/description (plain text or HTML).'),
  ticket_priority: ticketPrioritySchema,
  ticket_contact_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Contact ID at the Client (0 for none).'),
  ticket_asset_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Linked Asset ID belonging to the Client (0 for none).'),
  ticket_vendor_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Linked Vendor ID (0 for none).'),
  ticket_vendor_ticket_number: z
    .string()
    .max(255)
    .optional()
    .describe('External vendor case/ticket reference number.'),
  ticket_assigned_to: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Assigned ITFlow Agent user ID (0 for unassigned).'),
  ticket_billable: z
    .boolean()
    .optional()
    .describe('Whether the Ticket is billable (ignored on internal Tickets with client_id 0).'),
  ticket_project_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Project ID to attach this Ticket to (0 removes it from its Project).'),
  ticket_project_phase_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Project phase ID within ticket_project_id (0 for none).'),
  ticket_people: z
    .array(z.number().int().min(1))
    .optional()
    .describe('Contact IDs the Ticket is about (never emailed; replaces existing list when sent).'),
};

const ticketStateSchema = z.enum(['open', 'resolved', 'closed']);
type TicketState = z.infer<typeof ticketStateSchema>;

interface TicketFilters {
  state?: TicketState;
  ticket_assigned_to?: number;
  ticket_subject?: string;
}

/** From the timestamps, because the API has no endpoint for Ticket statuses. */
function ticketState(ticket: ItflowRecord): TicketState {
  if (ticket.ticket_closed_at) return 'closed';
  return ticket.ticket_resolved_at ? 'resolved' : 'open';
}

/** A check for all given filters, or undefined if there are none. */
function ticketMatcher(filters: TicketFilters): ((ticket: ItflowRecord) => boolean) | undefined {
  const { state, ticket_assigned_to: agentId } = filters;
  const subject = filters.ticket_subject?.toLowerCase();
  if (state === undefined && agentId === undefined && subject === undefined) {
    return undefined;
  }
  return (ticket) =>
    (state === undefined || ticketState(ticket) === state) &&
    (agentId === undefined || Number(ticket.ticket_assigned_to ?? 0) === agentId) &&
    (subject === undefined || String(ticket.ticket_subject ?? '').toLowerCase().includes(subject));
}

/** Left out of the list, because a page of full bodies would fill the assistant's context. */
const BODY_FIELDS = ['ticket_details'];

export const ticketTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_tickets',
    title: 'List Tickets',
    description:
      `List ITFlow Tickets visible to the API Key Agent, newest first, optionally filtered by Client, state, assigned Agent and subject. limit and offset count matching Tickets. Filters other than client_id search at most the newest ${MAX_SCANNED_RECORDS.toLocaleString('en-US')} Tickets: if scan_complete is false, older ones were not searched and a higher offset will not reach them, so pass client_id to narrow the search. Leaves out the Ticket body (${BODY_FIELDS.join(', ')}): use itflow_get_ticket to read it.`,
    module: 'support',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      state: ticketStateSchema
        .optional()
        .describe('Only Tickets in this state. "open" is every Ticket neither resolved nor closed.'),
      ticket_assigned_to: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('Only Tickets assigned to this Agent user ID (0 for unassigned).'),
      ticket_subject: z
        .string()
        .min(1)
        .optional()
        .describe('Only Tickets whose subject contains this text, ignoring case.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      omitFields(
        await listNewestFirst(client, 'tickets/read.php', {
          idField: 'ticket_id',
          query: { client_id: args.client_id },
          matches: ticketMatcher(args),
          limit: args.limit,
          offset: args.offset,
        }),
        BODY_FIELDS,
      ),
  }),

  defineTool({
    name: 'itflow_get_ticket',
    title: 'Get Ticket',
    description:
      'Fetch a single ITFlow Ticket by ticket_id, including its status details, tags, CCs, and linked people.',
    module: 'support',
    tier: 'read',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'tickets/read.php',
        { ticket_id: args.ticket_id, client_id: args.client_id },
        'Ticket',
      ),
  }),

  defineTool({
    name: 'itflow_create_ticket',
    title: 'Create Ticket',
    description:
      'Create a new ITFlow Ticket (for a Client or internal work when client_id is 0/omitted). Does not email the Client Contact; use ticket_notify="agents" to notify internal Agents only.',
    module: 'support',
    tier: 'write',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      ticket_subject: z
        .string()
        .min(1)
        .optional()
        .describe('Ticket subject line (required unless ticket_template_id provides one).'),
      ...ticketSharedFields,
      ticket_primary_contact: z
        .boolean()
        .optional()
        .describe('When ticket_contact_id is omitted, attach the Client primary Contact.'),
      ticket_status: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Initial open ticket_status_id (cannot be Resolved or Closed).'),
      ticket_invoice_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Client invoice_id this Ticket waits on.'),
      ticket_ccs: z
        .array(z.string().email())
        .optional()
        .describe('Email addresses to attach as Ticket CCs on creation.'),
      ticket_template_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Ticket template ID to populate defaults, tags, and tasks from.'),
      ticket_fill_ins: z
        .record(z.string(), z.string())
        .optional()
        .describe('Template fill-in answers as {"Placeholder": "value"}.'),
      ticket_notify: z
        .enum(['none', 'agents'])
        .optional()
        .describe(
          'Notification target: "none" (default, silent) or "agents" (notify internal ITFlow team/assigned Agent only; never emails the Contact).',
        ),
    },
    handler: async (args, { client }) =>
      client.create('tickets/create.php', {
        client_id: args.client_id ?? 0,
        ticket_subject: args.ticket_subject,
        ticket_details: args.ticket_details,
        ticket_priority: args.ticket_priority,
        ticket_contact_id: args.ticket_contact_id,
        ticket_primary_contact: toItflowFlag(args.ticket_primary_contact),
        ticket_asset_id: args.ticket_asset_id,
        ticket_vendor_id: args.ticket_vendor_id,
        ticket_vendor_ticket_number: args.ticket_vendor_ticket_number,
        ticket_assigned_to: args.ticket_assigned_to,
        ticket_billable: toItflowFlag(args.ticket_billable),
        ticket_project_id: args.ticket_project_id,
        ticket_project_phase_id: args.ticket_project_phase_id,
        ticket_people: args.ticket_people,
        ticket_ccs: args.ticket_ccs,
        ticket_status: args.ticket_status,
        ticket_invoice_id: args.ticket_invoice_id,
        ticket_template_id: args.ticket_template_id,
        ticket_fill_ins: args.ticket_fill_ins,
        ticket_notify: args.ticket_notify === 'agents' ? 'agents' : 0,
      }),
  }),

  defineTool({
    name: 'itflow_update_ticket',
    title: 'Update Ticket',
    description:
      'Update fields on an open ITFlow Ticket (closed Tickets cannot be updated). Omitted fields keep their current values.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to update.'),
      client_id: optionalWriteClientIdSchema,
      ticket_subject: z.string().min(1).optional().describe('Updated Ticket subject.'),
      ...ticketSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('tickets/update.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id ?? 0,
        ticket_subject: args.ticket_subject,
        ticket_details: args.ticket_details,
        ticket_priority: args.ticket_priority,
        ticket_contact_id: args.ticket_contact_id,
        ticket_asset_id: args.ticket_asset_id,
        ticket_vendor_id: args.ticket_vendor_id,
        ticket_vendor_ticket_number: args.ticket_vendor_ticket_number,
        ticket_assigned_to: args.ticket_assigned_to,
        ticket_billable: toItflowFlag(args.ticket_billable),
        ticket_project_id: args.ticket_project_id,
        ticket_project_phase_id: args.ticket_project_phase_id,
        ticket_people: args.ticket_people,
      }),
  }),

  defineTool({
    name: 'itflow_resolve_ticket',
    title: 'Resolve Ticket',
    description:
      'Mark an open ITFlow Ticket as Resolved (status 4), recording resolution SLA time. Can be reversed via itflow_reopen_ticket.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to resolve.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('tickets/resolve.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id ?? 0,
      }),
  }),

  defineTool({
    name: 'itflow_close_ticket',
    title: 'Close Ticket',
    description:
      'Close an ITFlow Ticket (status 5). Note: in ITFlow, closed Tickets are final and cannot be reopened or edited.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to close.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('tickets/close.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id ?? 0,
      }),
  }),

  defineTool({
    name: 'itflow_reopen_ticket',
    title: 'Reopen Ticket',
    description: 'Reopen a Resolved ITFlow Ticket back to Open (closed Tickets cannot be reopened).',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Resolved Ticket to reopen.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('tickets/reopen.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id ?? 0,
      }),
  }),

  defineTool({
    name: 'itflow_delete_ticket',
    title: 'Delete Ticket',
    description:
      'Permanently delete an open/resolved ITFlow Ticket along with its replies, tasks, attachments, and history. Closed Tickets cannot be deleted.',
    module: 'support',
    tier: 'destructive',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('tickets/delete.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id ?? 0,
      }),
  }),
];
