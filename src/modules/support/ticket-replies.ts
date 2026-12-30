import { z } from 'zod';
import type { ItflowClient } from '../../client.js';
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

/** The reply's type as ITFlow has it now: Internal, Public or Client. */
async function readReplyType(
  client: ItflowClient,
  args: { ticket_reply_id: number; client_id?: number },
): Promise<unknown> {
  const { item } = await client.get(
    'ticket_replies/read.php',
    { ticket_reply_id: args.ticket_reply_id, client_id: args.client_id },
    'Ticket reply',
  );
  return item.ticket_reply_type;
}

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
      'Edit an Internal Note, turn a Public Reply into an Internal Note (ticket_reply_type "Internal"), or change the time worked on either. Omitted fields keep their current values. Refused when it would change the text of a Public Reply: use itflow_update_ticket_public_reply for that. An Internal Note cannot be made public, and Client-authored replies cannot be edited.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      ticket_reply_id: z.number().int().min(1).describe('ID of the reply to edit.'),
      client_id: optionalWriteClientIdSchema,
      ticket_reply: z.string().min(1).optional().describe('Updated reply text (plain text or HTML).'),
      ticket_reply_type: z
        .enum(['Internal'])
        .optional()
        .describe('"Internal" hides a Public Reply from the Client by making it an Internal Note.'),
      ticket_reply_time_worked: timeWorkedSchema,
    },
    handler: async (args, { client }) => {
      if (args.ticket_reply !== undefined && args.ticket_reply_type !== 'Internal') {
        const type = await readReplyType(client, args);
        if (type !== 'Internal') {
          throw new Error(
            `Nothing was changed: this is not an Internal Note (ticket_reply_type is "${String(type)}"). To edit the text of a Public Reply, use itflow_update_ticket_public_reply, an External Action, instead. Client-authored replies cannot be edited.`,
          );
        }
      }
      return client.mutate('ticket_replies/update.php', {
        ticket_reply_id: args.ticket_reply_id,
        client_id: args.client_id ?? 0,
        ticket_reply: args.ticket_reply,
        ticket_reply_type: args.ticket_reply_type,
        ticket_reply_time_worked: args.ticket_reply_time_worked,
      });
    },
  }),

  defineTool({
    name: 'itflow_update_ticket_public_reply',
    title: 'Update Ticket Public Reply',
    description:
      'External Action: Edit the text of an existing Public Reply. The Client can read the new text in the client portal straight away, but no email is sent. Refused for Internal Notes, which cannot be made public: use itflow_send_ticket_public_reply to tell the Contact something new.',
    module: 'support',
    tier: 'external',
    idempotent: true,
    inputSchema: {
      ticket_reply_id: z.number().int().min(1).describe('ID of the Public Reply to edit.'),
      client_id: optionalWriteClientIdSchema,
      ticket_reply: z
        .string()
        .min(1)
        .describe('Updated Public Reply text that the Client can read (plain text or HTML).'),
      ticket_reply_time_worked: timeWorkedSchema,
    },
    handler: async (args, { client }) => {
      const type = await readReplyType(client, args);
      if (type !== 'Public') {
        throw new Error(
          `Nothing was changed: this is not a Public Reply (ticket_reply_type is "${String(type)}"). Use itflow_update_ticket_reply to edit an Internal Note. Client-authored replies cannot be edited.`,
        );
      }
      return client.mutate('ticket_replies/update.php', {
        ticket_reply_id: args.ticket_reply_id,
        client_id: args.client_id ?? 0,
        ticket_reply: args.ticket_reply,
        ticket_reply_time_worked: args.ticket_reply_time_worked,
      });
    },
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
