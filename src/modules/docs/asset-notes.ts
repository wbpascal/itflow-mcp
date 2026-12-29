import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  type ToolDefinition,
} from '../../tooling.js';

export const assetNoteTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_asset_notes',
    title: 'List Asset Notes',
    description:
      'List the notes kept on one ITFlow Asset, newest first, with the author as asset_note_created_by_name. Archived notes are included; they have asset_note_archived_at set.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      asset_id: z.number().int().min(1).describe('ID of the Asset whose notes to list (required).'),
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('asset_notes/read.php', {
        asset_id: args.asset_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_asset_note',
    title: 'Get Asset Note',
    description: 'Fetch a single ITFlow Asset note by asset_note_id, archived or not.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      asset_note_id: z.number().int().min(1).describe('ID of the Asset note to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'asset_notes/read.php',
        { asset_note_id: args.asset_note_id, client_id: args.client_id },
        'Asset note',
      ),
  }),

  defineTool({
    name: 'itflow_create_asset_note',
    title: 'Create Asset Note',
    description:
      "Record a note on an ITFlow Asset, authored by the API Key's Agent. Notes cannot be edited afterwards: to correct one, archive it and create another.",
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      asset_id: z.number().int().min(1).describe('ID of the Asset the note is about (required).'),
      asset_note_type: z
        .string()
        .trim()
        .min(1)
        .describe(
          'Note type (required): the name of an active asset_note_type Category, in any case (ITFlow ships Maintenance, Repair, Configuration, Upgrade, Inspection, Note). An unknown type is refused with the list of valid ones.',
        ),
      asset_note: z.string().trim().min(1).describe('Text of the note (required).'),
    },
    handler: async (args, { client }) =>
      client.create('asset_notes/create.php', {
        client_id: args.client_id,
        asset_id: args.asset_id,
        asset_note_type: args.asset_note_type,
        asset_note: args.asset_note,
      }),
  }),

  defineTool({
    name: 'itflow_archive_asset_note',
    title: 'Archive Asset Note',
    description:
      'Archive an active ITFlow Asset note (reversible via itflow_unarchive_asset_note). An already archived note returns an error and stays archived.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      asset_note_id: z.number().int().min(1).describe('ID of the Asset note to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('asset_notes/archive.php', {
        client_id: args.client_id,
        asset_note_id: args.asset_note_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_asset_note',
    title: 'Unarchive Asset Note',
    description:
      'Restore an archived ITFlow Asset note. A note that is not archived returns an error and stays active.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      asset_note_id: z.number().int().min(1).describe('ID of the Asset note to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('asset_notes/unarchive.php', {
        client_id: args.client_id,
        asset_note_id: args.asset_note_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_asset_note',
    title: 'Delete Asset Note',
    description:
      'Permanently delete an archived ITFlow Asset note. Irreversible; ITFlow requires the note to be archived first (itflow_archive_asset_note).',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      asset_note_id: z.number().int().min(1).describe('ID of the archived Asset note to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('asset_notes/delete.php', {
        client_id: args.client_id,
        asset_note_id: args.asset_note_id,
      }),
  }),
];
