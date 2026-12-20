import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const timeWorkedSchema = z
  .string()
  .regex(/^\d{1,3}:[0-5]\d:[0-5]\d$/, 'Expected HH:MM:SS format (e.g. 00:15:00)')
  .optional()
  .describe('Time worked on this reply in HH:MM:SS format (default 00:00:00).');

export const ticketReplyTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_ticket_replies',
    title: 'List Ticket Replies',
    description:
      'List replies and Internal Notes across Tickets or for a specific ticket_id, optionally filtering by type (Internal, Public, or Client).',
    module: 'support',
    tier: 'read',
    inputSchema: {
      ticket_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Filter replies to a single Ticket ID.'),
      client_id: optionalClientIdSchema,
      type: z
        .enum(['Internal', 'Public', 'Client'])
        .optional()
        .describe('Filter by reply type: Internal, Public, or Client.'),
      include_archived: z
        .boolean()
        .optional()
        .describe('Include archived replies (default false).'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('ticket_replies/read.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id,
        type: args.type,
        include_archived: toItflowFlag(args.include_archived),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_ticket_reply',
    title: 'Get Ticket Reply',
    description: 'Fetch a single Ticket reply or Internal Note by ticket_reply_id.',
    module: 'support',
    tier: 'read',
    inputSchema: {
      ticket_reply_id: z.number().int().min(1).describe('ID of the reply to fetch.'),
      client_id: optionalClientIdSchema,
      include_archived: z
        .boolean()
        .optional()
        .describe('Allow fetching an archived reply (default false).'),
    },
    handler: async (args, { client }) =>
      client.get(
        'ticket_replies/read.php',
        {
          ticket_reply_id: args.ticket_reply_id,
          client_id: args.client_id,
          include_archived: toItflowFlag(args.include_archived),
        },
        'Ticket reply',
      ),
  }),

  defineTool({
    name: 'itflow_add_ticket_internal_note',
    title: 'Add Ticket Internal Note',
    description:
      'Add a staff-only Internal Note to an open ITFlow Ticket. Never emails the Contact or CCs.',
    module: 'support',
    tier: 'write',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to add an Internal Note to.'),
      ticket_reply: z
        .string()
        .min(1)
        .describe('Internal Note body (plain text or HTML).'),
      client_id: optionalWriteClientIdSchema,
      ticket_reply_time_worked: timeWorkedSchema,
      ticket_status: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Optional active ticket_status_id to transition the Ticket to (4 resolves it; cannot set New or Closed).'),
    },
    handler: async (args, { client }) =>
      client.create('ticket_replies/create.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id,
        ticket_reply: args.ticket_reply,
        ticket_reply_type: 'Internal',
        ticket_reply_time_worked: args.ticket_reply_time_worked,
        ticket_status: args.ticket_status,
      }),
  }),

  defineTool({
    name: 'itflow_send_ticket_public_reply',
    title: 'Send Ticket Public Reply',
    description:
      'External Action: Post a Public Reply to an open ITFlow Ticket, emailing the Contact and CCs and counting toward first-response SLA.',
    module: 'support',
    tier: 'external',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to send a Public Reply on.'),
      ticket_reply: z
        .string()
        .min(1)
        .describe('Public Reply body to send to the Contact and CCs (plain text or HTML).'),
      client_id: optionalWriteClientIdSchema,
      ticket_reply_time_worked: timeWorkedSchema,
      ticket_status: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Optional active ticket_status_id to transition the Ticket to (4 resolves it; cannot set New or Closed).'),
    },
    handler: async (args, { client }) =>
      client.create('ticket_replies/create.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id,
        ticket_reply: args.ticket_reply,
        ticket_reply_type: 'Public',
        ticket_reply_time_worked: args.ticket_reply_time_worked,
        ticket_status: args.ticket_status,
      }),
  }),

  defineTool({
    name: 'itflow_update_ticket_reply',
    title: 'Update Ticket Reply',
    description:
      'Edit an Agent Internal Note or Public Reply (Client-authored replies cannot be edited). Changing ticket_reply_type does not send email.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      ticket_reply_id: z.number().int().min(1).describe('ID of the reply to edit.'),
      client_id: optionalWriteClientIdSchema,
      ticket_reply: z.string().min(1).optional().describe('Updated reply text (plain text or HTML).'),
      ticket_reply_type: z
        .enum(['Internal', 'Public'])
        .optional()
        .describe('Change visibility between Internal and Public (does not trigger email).'),
      ticket_reply_time_worked: timeWorkedSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('ticket_replies/update.php', {
        ticket_reply_id: args.ticket_reply_id,
        client_id: args.client_id ?? 0,
        ticket_reply: args.ticket_reply,
        ticket_reply_type: args.ticket_reply_type,
        ticket_reply_time_worked: args.ticket_reply_time_worked,
      }),
  }),

  defineTool({
    name: 'itflow_archive_ticket_reply',
    title: 'Archive Ticket Reply',
    description: 'Archive a Ticket reply or Internal Note so it is hidden from the Ticket thread.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      ticket_reply_id: z.number().int().min(1).describe('ID of the reply to archive.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('ticket_replies/archive.php', {
        ticket_reply_id: args.ticket_reply_id,
        client_id: args.client_id ?? 0,
      }),
  }),
];
