import { z } from 'zod';
import { defineTool, writeClientIdSchema, type ToolDefinition } from '../../tooling.js';

export const portalInviteTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_portal_invites',
    title: 'List Portal Invites',
    description:
      "List a Client's Portal Invites that are still waiting, newest first, with invite_state pending or expired. Accepted and cancelled invites are not listed. Always returns the full list; ITFlow does not paginate it.",
    module: 'clients',
    tier: 'read',
    inputSchema: {
      client_id: z.number().int().min(1).describe('ID of the Client whose waiting invites to list.'),
    },
    handler: async (args, { client }) => {
      const result = await client.list('portal_invites/read.php', { client_id: args.client_id });
      // portal_invites/read.php ignores limit/offset, so the full list is always here and
      // the has_more that client.list infers from its default limit would be wrong.
      return { ...result, limit: Math.max(result.limit, result.count), has_more: false };
    },
  }),

  defineTool({
    name: 'itflow_invite_contact_to_portal',
    title: 'Invite Contact to Portal',
    description:
      "External Action: Email an existing Contact an invitation to set up sign-in to their Client's portal. Accepting it gives the Contact sign-in access to that portal, where primary and technical Contacts see all of the Client's Tickets. Inviting again sends another email, replaces the earlier link, and clears any billing or technical role set on the waiting invite. Returns invite (invited, resent, or skipped); when skipped, no invite is waiting because of this call and message says why.",
    module: 'clients',
    tier: 'external',
    inputSchema: {
      client_id: writeClientIdSchema.describe('ID of the Client the Contact belongs to.'),
      contact_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the active Contact to invite, at the email address on their record.'),
    },
    handler: async (args, { client }) => {
      const { item: contact } = await client.get(
        'contacts/read.php',
        { contact_id: args.contact_id, client_id: args.client_id },
        'Contact',
      );
      if (Number(contact.contact_client_id) !== args.client_id) {
        throw new Error(
          `Contact ${args.contact_id} does not belong to Client ${args.client_id}. No invite was sent.`,
        );
      }
      // ITFlow ignores archived Contacts when matching the address, so accepting
      // would create a second Contact.
      if (contact.contact_archived_at) {
        throw new Error(`Contact ${args.contact_id} is archived. No invite was sent.`);
      }
      const email = String(contact.contact_email ?? '').trim();
      if (email === '') {
        throw new Error(`Contact ${args.contact_id} has no contact_email. No invite was sent.`);
      }

      // mutate, not create: a skipped invite is a success without an insert_id.
      const result = await client.mutate('portal_invites/create.php', {
        client_id: args.client_id,
        email,
        name: contact.contact_name,
      });
      const [row] = (result.items ?? []) as Array<{ insert_id?: unknown }>;
      return {
        invite: result.invite,
        ...(row?.insert_id === undefined ? {} : { invite_id: Number(row.insert_id) }),
        contact_id: args.contact_id,
        contact_name: contact.contact_name,
        contact_email: email,
        ...(result.message === undefined ? {} : { message: result.message }),
      };
    },
  }),

  defineTool({
    name: 'itflow_cancel_portal_invite',
    title: 'Cancel Portal Invite',
    description:
      'Cancel a waiting Portal Invite so that its link stops working. Only pending or expired invites can be cancelled. Does not remove portal access that was already granted.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      invite_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the invite to cancel, from itflow_list_portal_invites.'),
      client_id: writeClientIdSchema.describe('ID of the Client the invite is for.'),
    },
    handler: async (args, { client }) =>
      client.mutate('portal_invites/cancel.php', {
        invite_id: args.invite_id,
        client_id: args.client_id,
      }),
  }),
];
