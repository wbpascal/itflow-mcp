import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

export const ticketCcTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_ticket_ccs',
    title: 'List Ticket CCs',
    description: 'List all CC email addresses attached to a specific ITFlow Ticket.',
    module: 'support',
    tier: 'read',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket whose CCs to list.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) => {
      const result = await client.list('ticket_ccs/read.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id,
      });
      // ticket_ccs/read.php ignores limit/offset, so the full list is always here and
      // the has_more that client.list infers from its default limit would be wrong.
      return { ...result, limit: Math.max(result.limit, result.count), has_more: false };
    },
  }),

  defineTool({
    name: 'itflow_add_ticket_cc',
    title: 'Add Ticket CC',
    description:
      'Add one or more CC email addresses to an open ITFlow Ticket without immediately emailing them.',
    module: 'support',
    tier: 'write',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to add CCs to.'),
      ticket_cc_email: z
        .union([z.string().email(), z.array(z.string().email()).min(1)])
        .describe('One email address or an array of email addresses to CC.'),
      client_id: optionalWriteClientIdSchema,
      ticket_cc_vendor: z
        .boolean()
        .optional()
        .describe('True to mark as a Vendor CC, false for a Client CC (omit for ITFlow default detection).'),
    },
    handler: async (args, { client }) =>
      client.create('ticket_ccs/create.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id,
        ticket_cc_email: args.ticket_cc_email,
        ticket_cc_vendor: toItflowFlag(args.ticket_cc_vendor),
        ticket_cc_notify: 0,
      }),
  }),

  defineTool({
    name: 'itflow_add_ticket_cc_and_notify',
    title: 'Add Ticket CC and Notify',
    description:
      'External Action: Add one or more Client CC email addresses to an open ITFlow Ticket and immediately email each new CC a link to the Ticket.',
    module: 'support',
    tier: 'external',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to add CCs to.'),
      ticket_cc_email: z
        .union([z.string().email(), z.array(z.string().email()).min(1)])
        .describe('One email address or an array of email addresses to CC and notify.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.create('ticket_ccs/create.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id,
        ticket_cc_email: args.ticket_cc_email,
        ticket_cc_notify: 1,
      }),
  }),

  defineTool({
    name: 'itflow_remove_ticket_cc',
    title: 'Remove Ticket CC',
    description:
      'Remove a CC from an open ITFlow Ticket by ticket_cc_id, or by ticket_id + ticket_cc_email.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      ticket_cc_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('ID of the CC record to remove (alternative to ticket_id + ticket_cc_email).'),
      ticket_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Ticket ID (required when removing by ticket_cc_email).'),
      ticket_cc_email: z
        .string()
        .email()
        .optional()
        .describe('CC email address to remove (requires ticket_id).'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) => {
      if (!args.ticket_cc_id && !(args.ticket_id && args.ticket_cc_email)) {
        throw new Error(
          'Provide either ticket_cc_id, or both ticket_id and ticket_cc_email.',
        );
      }
      return client.mutate('ticket_ccs/delete.php', {
        ticket_cc_id: args.ticket_cc_id,
        ticket_id: args.ticket_id,
        ticket_cc_email: args.ticket_cc_email,
        client_id: args.client_id,
      });
    },
  }),
];
