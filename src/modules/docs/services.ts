import { z } from 'zod';
import {
  defineTool,
  isoDateOrEmptySchema,
  optionalClientIdSchema,
  paginationSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const SERVICE_REVIEW_INTERVALS = new Set([0, 1, 3, 6, 12, 24]);

const serviceSharedFields = {
  service_description: z.string().max(200).optional().describe('Description of the Service.'),
  service_category: z
    .string()
    .max(50)
    .optional()
    .describe(
      'Service category (e.g. Email, Backup, Network, Internet, Security, Web, Cloud, Phones, Identity, Remote access).',
    ),
  service_importance: z
    .enum(['High', 'Medium', 'Low'])
    .optional()
    .describe('Outage impact level: High, Medium (default), or Low.'),
  service_backup: z
    .string()
    .max(500)
    .optional()
    .describe('Backup / failover details for the Service.'),
  service_notes: z.string().optional().describe('Free-form notes about the Service.'),
  service_review_interval: z
    .number()
    .int()
    .refine(
      (value) => SERVICE_REVIEW_INTERVALS.has(value),
      'Expected review interval of 0, 1, 3, 6, 12, or 24 months',
    )
    .optional()
    .describe('Review cadence in months: 0 (not scheduled), 1, 3, 6, 12, or 24.'),
  service_review_due: isoDateOrEmptySchema.describe(
    'Next review due date (YYYY-MM-DD, or empty string to recalculate from service_review_interval).',
  ),
};

export const serviceTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_services',
    title: 'List Services',
    description:
      'List ITFlow Services visible to the API Key Agent, optionally filtering by client_id, exact service_name, review_due (due within 30 days or overdue), or including archived Services.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      service_name: z.string().optional().describe('Exact Service name to filter by.'),
      review_due: z
        .boolean()
        .optional()
        .describe('When true, return only active Services whose review is due within 30 days or overdue.'),
      archived: z
        .boolean()
        .optional()
        .describe('When true, include archived Services in list results (ignored when review_due is true).'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('services/read.php', {
        client_id: args.client_id,
        service_name: args.service_name,
        // Upstream checks isset($_GET['review_due']), so omit unless explicitly true.
        review_due: args.review_due ? 1 : undefined,
        archived: toItflowFlag(args.archived),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_service',
    title: 'Get Service',
    description: 'Fetch a single ITFlow Service by service_id, including its tags.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      service_id: z.number().int().min(1).describe('ID of the Service to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'services/read.php',
        { service_id: args.service_id, client_id: args.client_id },
        'Service',
      ),
  }),

  defineTool({
    name: 'itflow_create_service',
    title: 'Create Service',
    description: 'Create a new ITFlow Service belonging to a Client.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      service_name: z.string().min(1).max(200).describe('Name of the Service (required).'),
      ...serviceSharedFields,
    },
    handler: async (args, { client }) =>
      client.create('services/create.php', {
        client_id: args.client_id,
        service_name: args.service_name,
        service_description: args.service_description,
        service_category: args.service_category,
        service_importance: args.service_importance,
        service_backup: args.service_backup,
        service_notes: args.service_notes,
        service_review_interval: args.service_review_interval,
        service_review_due: args.service_review_due,
      }),
  }),

  defineTool({
    name: 'itflow_update_service',
    title: 'Update Service',
    description:
      'Update fields on an active ITFlow Service. Omitted fields keep their current values (changing service_review_interval without service_review_due recalculates the next review date).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      service_id: z.number().int().min(1).describe('ID of the Service to update.'),
      service_name: z.string().min(1).max(200).optional().describe('Updated Service name.'),
      ...serviceSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('services/update.php', {
        client_id: args.client_id,
        service_id: args.service_id,
        service_name: args.service_name,
        service_description: args.service_description,
        service_category: args.service_category,
        service_importance: args.service_importance,
        service_backup: args.service_backup,
        service_notes: args.service_notes,
        service_review_interval: args.service_review_interval,
        service_review_due: args.service_review_due,
      }),
  }),

  defineTool({
    name: 'itflow_archive_service',
    title: 'Archive Service',
    description: 'Archive an active ITFlow Service (reversible via itflow_unarchive_service).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      service_id: z.number().int().min(1).describe('ID of the Service to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('services/archive.php', {
        client_id: args.client_id,
        service_id: args.service_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_service',
    title: 'Unarchive Service',
    description: 'Restore an archived ITFlow Service.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      service_id: z.number().int().min(1).describe('ID of the Service to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('services/unarchive.php', {
        client_id: args.client_id,
        service_id: args.service_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_service',
    title: 'Delete Service',
    description:
      'Permanently delete an archived ITFlow Service along with its links and tags. Irreversible; ITFlow requires the Service to be archived first.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      service_id: z.number().int().min(1).describe('ID of the archived Service to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('services/delete.php', {
        client_id: args.client_id,
        service_id: args.service_id,
      }),
  }),
];
