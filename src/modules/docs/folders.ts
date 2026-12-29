import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const folderIdSchema = z.number().int().min(1);
const folderNameSchema = z.string().trim().min(1).max(200);
const parentFolderSchema = z.number().int().min(0).optional();

export const folderTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_folders',
    title: 'List Folders',
    description:
      'List ITFlow Folders by name, optionally for one Client. Folders form a tree through parent_folder, where 0 is the top level. They hold both Files and Documents: a folder_id from here is also the document_folder_id of the Document tools.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('folders/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_folder',
    title: 'Get Folder',
    description:
      'Fetch a single ITFlow Folder by folder_id, with its name and parent_folder. List its Files with itflow_list_files.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      folder_id: folderIdSchema.describe('ID of the Folder to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'folders/read.php',
        { folder_id: args.folder_id, client_id: args.client_id },
        'Folder',
      ),
  }),

  defineTool({
    name: 'itflow_create_folder',
    title: 'Create Folder',
    description:
      'Create a Folder for a Client, at the top level or inside another of its Folders. ITFlow allows several Folders with the same name.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema.describe('ID of the Client the Folder is for.'),
      folder_name: folderNameSchema.describe('Name of the Folder (required, up to 200 characters).'),
      parent_folder: parentFolderSchema.describe(
        'ID of the Folder to create it in (0 or omitted for the top level).',
      ),
    },
    handler: async (args, { client }) =>
      client.create('folders/create.php', {
        client_id: args.client_id,
        folder_name: args.folder_name,
        parent_folder: args.parent_folder,
      }),
  }),

  defineTool({
    name: 'itflow_update_folder',
    title: 'Update Folder',
    description:
      'Rename an ITFlow Folder or move it into another Folder of the same Client (at least one is required). A Folder cannot be moved into itself or one of its own subfolders.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      folder_id: folderIdSchema.describe('ID of the Folder to update.'),
      client_id: optionalWriteClientIdSchema,
      folder_name: folderNameSchema.optional().describe('Updated name (up to 200 characters).'),
      parent_folder: parentFolderSchema.describe(
        'ID of the Folder to move it into (0 for the top level).',
      ),
    },
    handler: async (args, { client }) => {
      if (args.folder_name === undefined && args.parent_folder === undefined) {
        throw new Error('Provide at least one of folder_name or parent_folder.');
      }
      return client.mutate('folders/update.php', {
        folder_id: args.folder_id,
        client_id: args.client_id,
        folder_name: args.folder_name,
        parent_folder: args.parent_folder,
      });
    },
  }),

  defineTool({
    name: 'itflow_delete_folder',
    title: 'Delete Folder',
    description:
      'Permanently delete an ITFlow Folder. Irreversible, with no archive step. Its Files, Documents, and subfolders are kept and move up to the parent Folder.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      folder_id: folderIdSchema.describe('ID of the Folder to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('folders/delete.php', {
        folder_id: args.folder_id,
        client_id: args.client_id,
      }),
  }),
];
