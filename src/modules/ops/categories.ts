import { z } from 'zod';
import {
  defineTool,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

export const categoryTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_categories',
    title: 'List Categories',
    description:
      'List configured ITFlow Categories (Expense, Income, Referral, Ticket, asset_status, software_type, kb, etc.), optionally filtered by kind, category_name, or archived.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      kind: z
        .string()
        .min(1)
        .optional()
        .describe(
          'Optional Category kind (e.g. Expense, Income, Referral, Ticket, network_interface, asset_status, software_type, rack_type, contact_note_type, kb, asset_note_type).',
        ),
      category_name: z
        .string()
        .min(1)
        .optional()
        .describe('Filter Categories by exact name (case-insensitive).'),
      archived: z
        .boolean()
        .optional()
        .describe('When true, include archived Categories in list results.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('categories/read.php', {
        kind: args.kind,
        category_name: args.category_name,
        archived: toItflowFlag(args.archived),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_category',
    title: 'Get Category',
    description: 'Fetch a single ITFlow Category (active or archived) by category_id.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      category_id: z.number().int().min(1).describe('ID of the Category to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('categories/read.php', { category_id: args.category_id }, 'Category'),
  }),
];
