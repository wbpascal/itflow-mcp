import { z } from 'zod';
import { describeScan, listOldestFirst } from '../../scan.js';
import {
  defineTool,
  omitFields,
  optionalClientIdSchema,
  paginationSchema,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const documentSharedFields = {
  document_description: z.string().optional().describe('Short description of the Document.'),
  document_markdown: z
    .string()
    .optional()
    .describe(
      'Document body in Markdown (preferred when ITFlow Markdown support is enabled; takes precedence over document_content).',
    ),
  document_content: z
    .string()
    .optional()
    .describe('Document body in HTML (used when document_markdown is not provided).'),
  document_folder_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'ID of a Folder of the Client, for example the document_folder_id of another Document (0 for the top level).',
    ),
};

/** Left out of the list, because a page of full bodies would fill the assistant's context. */
const BODY_FIELDS = ['document_content', 'document_content_raw', 'document_markdown'];

export const documentTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_documents',
    title: 'List Documents',
    description:
      `List active (non-archived) ITFlow Documents visible to the API Key Agent, oldest first, optionally filtered by Client and name. ${describeScan('Documents', 'oldest')} Leaves out the Document body (${BODY_FIELDS.join(', ')}): use itflow_get_document to read it.`,
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      document_name: z
        .string()
        .min(1)
        .optional()
        .describe('Only Documents whose name contains this text, ignoring case.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) => {
      const name = args.document_name?.toLowerCase();
      return omitFields(
        await listOldestFirst(client, 'documents/read.php', {
          query: { client_id: args.client_id },
          matches:
            name === undefined
              ? undefined
              : (document) => String(document.document_name ?? '').toLowerCase().includes(name),
          limit: args.limit,
          offset: args.offset,
        }),
        BODY_FIELDS,
      );
    },
  }),

  defineTool({
    name: 'itflow_get_document',
    title: 'Get Document',
    description: 'Fetch a single active ITFlow Document by document_id, including its tags.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      document_id: z.number().int().min(1).describe('ID of the Document to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'documents/read.php',
        { document_id: args.document_id, client_id: args.client_id },
        'Document',
      ),
  }),

  defineTool({
    name: 'itflow_create_document',
    title: 'Create Document',
    description:
      'Create a new ITFlow Document belonging to a Client. Provide document_name and either document_markdown or document_content.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      document_name: z.string().min(1).describe('Title/name of the Document (required).'),
      ...documentSharedFields,
    },
    handler: async (args, { client }) => {
      const hasMarkdown =
        args.document_markdown !== undefined && args.document_markdown.trim() !== '';
      const hasHtml = args.document_content !== undefined && args.document_content !== '';
      if (!hasMarkdown && !hasHtml) {
        throw new Error(
          'Provide non-empty document_markdown or document_content when creating a Document.',
        );
      }
      return client.create('documents/create.php', {
        client_id: args.client_id,
        document_name: args.document_name,
        document_description: args.document_description,
        document_markdown: args.document_markdown,
        document_content: args.document_content,
        document_folder_id: args.document_folder_id,
      });
    },
  }),

  defineTool({
    name: 'itflow_update_document',
    title: 'Update Document',
    description:
      'Update an ITFlow Document while preserving the prior version in ITFlow document_versions history. Omitted fields keep their current values.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      document_id: z.number().int().min(1).describe('ID of the Document to update.'),
      document_name: z.string().min(1).optional().describe('Updated Document title/name.'),
      ...documentSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('documents/update.php', {
        client_id: args.client_id,
        document_id: args.document_id,
        document_name: args.document_name,
        document_description: args.document_description,
        document_markdown: args.document_markdown,
        document_content: args.document_content,
        document_folder_id: args.document_folder_id,
      }),
  }),

  defineTool({
    name: 'itflow_archive_document',
    title: 'Archive Document',
    description: 'Archive an active ITFlow Document (reversible via itflow_unarchive_document).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      document_id: z.number().int().min(1).describe('ID of the Document to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('documents/archive.php', {
        client_id: args.client_id,
        document_id: args.document_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_document',
    title: 'Unarchive Document',
    description: 'Restore an archived ITFlow Document.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      document_id: z.number().int().min(1).describe('ID of the Document to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('documents/unarchive.php', {
        client_id: args.client_id,
        document_id: args.document_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_document',
    title: 'Delete Document',
    description:
      'Permanently delete an archived ITFlow Document along with its versions, links, and uploaded files. Irreversible; ITFlow requires the Document to be archived first.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      document_id: z.number().int().min(1).describe('ID of the archived Document to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('documents/delete.php', {
        client_id: args.client_id,
        document_id: args.document_id,
      }),
  }),
];
