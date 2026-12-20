import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

export const agentTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_agents',
    title: 'List Agents',
    description:
      'List ITFlow Agents (backed by technicians/read.php) with their Roles and status, optionally including archived Agents.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      archived: z
        .boolean()
        .optional()
        .describe('When true, include archived Agents in list results.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('technicians/read.php', {
        archived: toItflowFlag(args.archived),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_agent',
    title: 'Get Agent',
    description: 'Fetch a single ITFlow Agent (active or archived) by technician_id.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      technician_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Agent to fetch (technician_id in ITFlow).'),
    },
    handler: async (args, { client }) =>
      client.get(
        'technicians/read.php',
        { technician_id: args.technician_id },
        'Agent',
      ),
  }),

  defineTool({
    name: 'itflow_list_agent_time',
    title: 'List Agent Ticket Time',
    description:
      'Summarize time worked by ITFlow Agents on Tickets (backed by technicians/time.php), filtered by year, optional month, technician_id, or client_id.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      year: z
        .number()
        .int()
        .min(2000)
        .max(2100)
        .optional()
        .describe('4-digit year to filter by (defaults to current year).'),
      month: z
        .number()
        .int()
        .min(1)
        .max(12)
        .optional()
        .describe('Optional month number (1-12). Omit to aggregate across the full year.'),
      technician_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Filter time worked to a single Agent (technician_id in ITFlow).'),
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('technicians/time.php', {
        year: args.year,
        month: args.month,
        technician_id: args.technician_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),
];
