import { z } from 'zod';
import {
  defineTool,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

// Note: Credential Vault ("credential") is explicitly excluded per GLOSSARY.md.
const tagKindSchema = z
  .enum([
    'client',
    'location',
    'contact',
    'asset',
    'vendor',
    'domain',
    'license',
    'software',
    'service',
    'network',
    'document',
    'ticket',
    'kb_article',
  ])
  .describe(
    'Record kind for the Tag: client, location, contact, asset, vendor, domain, license (or software), service, network, document, ticket, or kb_article.',
  );

export const tagTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_tags',
    title: 'List Tags',
    description:
      'List ITFlow Tags visible to the API Key Agent (or the Tags attached to a specific record when kind and record_id are provided).',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      kind: tagKindSchema.optional(),
      record_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Return Tags attached to this specific record ID (requires kind).'),
      tag_name: z.string().min(1).optional().describe('Filter Tags by exact name (case-insensitive).'),
      archived: z
        .boolean()
        .optional()
        .describe('When true, include archived Tags in list results.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) => {
      if (args.record_id !== undefined && args.kind === undefined) {
        throw new Error('Provide kind when filtering Tags by record_id.');
      }
      return client.list('tags/read.php', {
        kind: args.kind,
        record_id: args.record_id,
        tag_name: args.tag_name,
        archived: toItflowFlag(args.archived),
        limit: args.limit,
        offset: args.offset,
      });
    },
  }),

  defineTool({
    name: 'itflow_get_tag',
    title: 'Get Tag',
    description:
      'Fetch a single ITFlow Tag by tag_id, including tag_record_ids visible to the API Key Agent.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      tag_id: z.number().int().min(1).describe('ID of the Tag to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('tags/read.php', { tag_id: args.tag_id }, 'Tag'),
  }),

  defineTool({
    name: 'itflow_create_tag',
    title: 'Create Tag',
    description:
      'Create a new ITFlow Tag for a given record kind (requires an admin API Key Agent).',
    module: 'ops',
    tier: 'write',
    inputSchema: {
      kind: tagKindSchema,
      name: z.string().min(1).describe('Unique Tag name within its kind (required).'),
      description: z.string().optional().describe('Optional Tag description.'),
      color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/, 'Expected #rrggbb hex color')
        .optional()
        .describe('Optional hex color (#rrggbb).'),
      icon: z.string().optional().describe('Optional Font Awesome icon name (defaults to "tag").'),
    },
    handler: async (args, { client }) =>
      client.create('tags/create.php', {
        kind: args.kind,
        name: args.name,
        description: args.description,
        color: args.color,
        icon: args.icon,
      }),
  }),

  defineTool({
    name: 'itflow_update_record_tags',
    title: 'Update Record Tags',
    description:
      'Set, add, or remove Tags on a specific ITFlow record (identified by kind and record_id). Returns the resulting Tag list and change summary.',
    module: 'ops',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      kind: tagKindSchema,
      record_id: z.number().int().min(1).describe('ID of the target record to tag.'),
      tags: z
        .array(z.union([z.number().int().min(1), z.string().min(1)]))
        .describe('Array of Tag IDs or Tag names (empty array clears Tags when mode="set").'),
      mode: z
        .enum(['set', 'add', 'remove'])
        .optional()
        .describe('Tag update mode: "set" (default, replaces all), "add", or "remove".'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('tags/update.php', {
        kind: args.kind,
        record_id: args.record_id,
        tags: args.tags,
        mode: args.mode,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_tag',
    title: 'Delete Tag',
    description:
      'Permanently delete an ITFlow Tag and remove it from all records (requires an admin API Key Agent; blocked if referenced by Recurring Invoice seat counting). Irreversible.',
    module: 'ops',
    tier: 'destructive',
    inputSchema: {
      tag_id: z.number().int().min(1).describe('ID of the Tag to permanently delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('tags/delete.php', {
        tag_id: args.tag_id,
      }),
  }),
];
