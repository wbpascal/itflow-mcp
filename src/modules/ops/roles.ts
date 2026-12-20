import { z } from 'zod';
import {
  defineTool,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

export const roleTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_roles',
    title: 'List Roles',
    description:
      'List ITFlow Agent Roles and their module permission levels (non-admin API Keys see only their own Agent Role).',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      archived: z
        .boolean()
        .optional()
        .describe('When true, include archived Roles (admin API Keys only).'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('roles/read.php', {
        archived: toItflowFlag(args.archived),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_role',
    title: 'Get Role',
    description: 'Fetch a single ITFlow Agent Role and its module permission levels by role_id.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      role_id: z.number().int().min(1).describe('ID of the Role to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('roles/read.php', { role_id: args.role_id }, 'Role'),
  }),
];
