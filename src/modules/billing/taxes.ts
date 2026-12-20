import { z } from 'zod';
import {
  defineTool,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

export const taxTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_taxes',
    title: 'List Taxes',
    description:
      'List configured ITFlow Tax rates and their components, optionally including archived Tax rates.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      archived: z
        .boolean()
        .optional()
        .describe('When true, include archived Tax rates in list results.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('taxes/read.php', {
        archived: toItflowFlag(args.archived),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_tax',
    title: 'Get Tax',
    description: 'Fetch a single ITFlow Tax rate (active or archived) by tax_id, including its components.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      tax_id: z.number().int().min(1).describe('ID of the Tax rate to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('taxes/read.php', { tax_id: args.tax_id }, 'Tax'),
  }),
];
