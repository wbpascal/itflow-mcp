import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const softwareKeyIdSchema = z.number().int().min(1);

export const softwareKeyTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_software_keys',
    title: 'List Software Keys',
    description:
      'List the Software Keys of one ITFlow Software record, oldest first, in full and with the assets and contacts each is handed to. Always returns the full list; ITFlow does not paginate it.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      software_id: z.number().int().min(1).describe('ID of the Software record whose keys to list.'),
      software_key_id: softwareKeyIdSchema.optional().describe('Return only this Software Key.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) => {
      const result = await client.list('software_keys/read.php', {
        software_id: args.software_id,
        software_key_id: args.software_key_id,
        client_id: args.client_id,
      });
      // software_keys/read.php ignores limit/offset, so the full list is always here and
      // the has_more that client.list infers from its default limit would be wrong.
      return { ...result, limit: Math.max(result.limit, result.count), has_more: false };
    },
  }),

  defineTool({
    name: 'itflow_create_software_keys',
    title: 'Create Software Keys',
    description:
      'Add one or more Software Keys to an ITFlow Software record. Keys it already has are skipped, ignoring case; an error is returned when none are new. Returns added (how many were added) and insert_id (the last one only).',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      software_id: z.number().int().min(1).describe('ID of the Software record to add keys to.'),
      client_id: optionalWriteClientIdSchema,
      keys: z
        .array(
          // ITFlow would split a key on line breaks and silently cut it at 400 characters.
          z
            .string()
            .max(400)
            .regex(/^[^\r\n]*$/, 'A key cannot contain line breaks')
            .regex(/\S/, 'A key cannot be blank'),
        )
        .min(1)
        .describe('Keys to add, one per array entry (up to 400 characters each, no line breaks).'),
    },
    handler: async (args, { client }) =>
      client.create('software_keys/create.php', {
        software_id: args.software_id,
        client_id: args.client_id,
        keys: args.keys,
      }),
  }),

  defineTool({
    name: 'itflow_update_software_key',
    title: 'Update Software Key',
    description:
      'Change a Software Key or who it is handed to (send at least one of software_key, asset_ids, or contact_ids). asset_ids and contact_ids each replace that whole list; an omitted list is unchanged. Each new holder also gets a seat on the Software record, but removing a holder does not free their seat: use itflow_set_software_seats for that. Returns a warning when the Software is over its seat count.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      software_key_id: softwareKeyIdSchema.describe('ID of the Software Key to update.'),
      client_id: optionalWriteClientIdSchema,
      software_key: z
        .string()
        .trim()
        .min(1)
        .max(400)
        .optional()
        .describe('Updated key (up to 400 characters).'),
      asset_ids: z
        .array(z.number().int().min(1))
        .optional()
        .describe(
          'Full list of active Client Asset IDs the key is handed to (empty array clears the list).',
        ),
      contact_ids: z
        .array(z.number().int().min(1))
        .optional()
        .describe(
          'Full list of active Client Contact IDs the key is handed to (empty array clears the list).',
        ),
    },
    handler: async (args, { client }) => {
      if (
        args.software_key === undefined &&
        args.asset_ids === undefined &&
        args.contact_ids === undefined
      ) {
        throw new Error('Provide at least one of software_key, asset_ids, or contact_ids.');
      }
      return client.mutate('software_keys/update.php', {
        software_key_id: args.software_key_id,
        client_id: args.client_id,
        software_key: args.software_key,
        asset_ids: args.asset_ids,
        contact_ids: args.contact_ids,
      });
    },
  }),

  defineTool({
    name: 'itflow_delete_software_key',
    title: 'Delete Software Key',
    description:
      'Permanently delete a Software Key. Irreversible, with no archive step. The seats of whoever it was handed to stay assigned.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      software_key_id: softwareKeyIdSchema.describe('ID of the Software Key to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('software_keys/delete.php', {
        software_key_id: args.software_key_id,
        client_id: args.client_id,
      }),
  }),
];
