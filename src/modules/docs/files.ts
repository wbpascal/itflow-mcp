import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  type ToolDefinition,
} from '../../tooling.js';

const fileIdSchema = z.number().int().min(1);

export const fileTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_files',
    title: 'List Files',
    description:
      "List details of ITFlow Files, newest first, optionally for one Client or Folder. Returns details only, not the Files' content. Archived Files are always included; they have file_archived_at set.",
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      folder_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          'Only Files directly in this Folder (0 for the top level, which without a client_id covers every Client the Agent can reach). Omit for all Folders.',
        ),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('files/read.php', {
        client_id: args.client_id,
        folder_id: args.folder_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_file',
    title: 'Get File',
    description:
      "Fetch the details of a single ITFlow File by file_id, not its content. Archived Files are returned too; they have file_archived_at set.",
    module: 'docs',
    tier: 'read',
    inputSchema: {
      file_id: fileIdSchema.describe('ID of the File to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get('files/read.php', { file_id: args.file_id, client_id: args.client_id }, 'File'),
  }),

  defineTool({
    name: 'itflow_update_file',
    title: 'Update File',
    description:
      'Rename an ITFlow File, change its description, or move it to another Folder of the same Client (at least one is required). Omitted fields keep their current values.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      file_id: fileIdSchema.describe('ID of the File to update.'),
      client_id: optionalWriteClientIdSchema,
      file_name: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe(
          'Updated name (up to 200 characters). Replaces the whole name, so keep the extension.',
        ),
      file_description: z
        .string()
        .max(250)
        .optional()
        .describe('Updated description (up to 250 characters; empty string clears it).'),
      folder_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('Folder to move the File to, from itflow_list_folders (0 for the top level).'),
    },
    handler: async (args, { client }) => {
      if (
        args.file_name === undefined &&
        args.file_description === undefined &&
        args.folder_id === undefined
      ) {
        throw new Error('Provide at least one of file_name, file_description, or folder_id.');
      }
      return client.mutate('files/update.php', {
        file_id: args.file_id,
        client_id: args.client_id,
        file_name: args.file_name,
        file_description: args.file_description,
        folder_id: args.folder_id,
      });
    },
  }),

  defineTool({
    name: 'itflow_archive_file',
    title: 'Archive File',
    description: 'Archive an active ITFlow File (reversible via itflow_unarchive_file).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      file_id: fileIdSchema.describe('ID of the File to archive.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('files/archive.php', { file_id: args.file_id, client_id: args.client_id }),
  }),

  defineTool({
    name: 'itflow_unarchive_file',
    title: 'Unarchive File',
    description: 'Restore an archived ITFlow File.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      file_id: fileIdSchema.describe('ID of the File to restore.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('files/unarchive.php', { file_id: args.file_id, client_id: args.client_id }),
  }),

  defineTool({
    name: 'itflow_delete_file',
    title: 'Delete File',
    description:
      'Permanently delete an archived ITFlow File and its content. Irreversible; ITFlow requires the File to be archived first.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      file_id: fileIdSchema.describe('ID of the archived File to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('files/delete.php', { file_id: args.file_id, client_id: args.client_id }),
  }),
];
