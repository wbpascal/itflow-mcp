import { z } from 'zod';
import { describeScan, listOldestFirst } from '../../scan.js';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const isoDateOrEmptySchema = z
  .string()
  .regex(/^$|^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date or empty string')
  .optional();

const projectSharedFields = {
  project_description: z.string().optional().describe('Description of the Project.'),
  project_start: isoDateOrEmptySchema.describe('Project start date (YYYY-MM-DD, or empty string to clear).'),
  project_due: isoDateOrEmptySchema.describe('Project due date (YYYY-MM-DD, not before start, or empty string to clear).'),
  project_budget_hours: z
    .union([z.number().min(0), z.literal('')])
    .optional()
    .describe('Budgeted hours sold for the Project (or empty string to clear).'),
  project_manager: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Active Agent user ID managing the Project (0 for none).'),
  project_contact_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Client Contact ID associated with the Project (0 for none).'),
};

export const projectTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_projects',
    title: 'List Projects',
    description:
      `List ITFlow Projects (open, completed, and archived), oldest first, optionally filtered by Client (client_id 0 for internal Projects) and state. ${describeScan('Projects', 'oldest')}`,
    module: 'support',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      state: z
        .enum(['open', 'completed'])
        .optional()
        .describe(
          'Only Projects in this state. Archived Projects are included; they have project_archived_at set.',
        ),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      listOldestFirst(client, 'projects/read.php', {
        query: { client_id: args.client_id },
        matches:
          args.state &&
          ((project) => Boolean(project.project_completed_at) === (args.state === 'completed')),
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_project',
    title: 'Get Project',
    description:
      'Fetch a single ITFlow Project by project_id, including its linked Tickets, progress stats, and phases.',
    module: 'support',
    tier: 'read',
    inputSchema: {
      project_id: z.number().int().min(1).describe('ID of the Project to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'projects/read.php',
        { project_id: args.project_id, client_id: args.client_id },
        'Project',
      ),
  }),

  defineTool({
    name: 'itflow_create_project',
    title: 'Create Project',
    description:
      'Create a new ITFlow Project (for a Client or internal work when client_id is 0/omitted), optionally raising Tickets from a Project template.',
    module: 'support',
    tier: 'write',
    inputSchema: {
      project_name: z.string().min(1).max(255).describe('Name of the Project (required).'),
      client_id: optionalWriteClientIdSchema,
      ...projectSharedFields,
      project_template_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Optional Project template ID to raise Tickets from on creation.'),
      assign_to_manager: z
        .boolean()
        .optional()
        .describe('Assign template-raised Tickets to project_manager instead of each template Agent.'),
    },
    handler: async (args, { client }) =>
      client.create('projects/create.php', {
        project_name: args.project_name,
        client_id: args.client_id ?? 0,
        project_description: args.project_description,
        project_start: args.project_start,
        project_due: args.project_due,
        project_budget_hours: args.project_budget_hours,
        project_manager: args.project_manager,
        project_contact_id: args.project_contact_id,
        project_template_id: args.project_template_id,
        assign_to_manager: toItflowFlag(args.assign_to_manager),
      }),
  }),

  defineTool({
    name: 'itflow_update_project',
    title: 'Update Project',
    description:
      'Update fields on a non-archived ITFlow Project. Provide at least one field to change.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      project_id: z.number().int().min(1).describe('ID of the Project to update.'),
      client_id: optionalWriteClientIdSchema,
      project_name: z.string().min(1).max(255).optional().describe('Updated Project name.'),
      ...projectSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('projects/update.php', {
        project_id: args.project_id,
        client_id: args.client_id,
        project_name: args.project_name,
        project_description: args.project_description,
        project_start: args.project_start,
        project_due: args.project_due,
        project_budget_hours: args.project_budget_hours,
        project_manager: args.project_manager,
        project_contact_id: args.project_contact_id,
      }),
  }),

  defineTool({
    name: 'itflow_apply_project_template',
    title: 'Apply Project Template',
    description:
      'Raise a Project template’s Tickets onto an open ITFlow Project (does not email the Client).',
    module: 'support',
    tier: 'write',
    inputSchema: {
      project_id: z.number().int().min(1).describe('ID of the open Project.'),
      project_template_id: z.number().int().min(1).describe('ID of the active Project template to apply.'),
      client_id: optionalWriteClientIdSchema,
      assign_to_manager: z
        .boolean()
        .optional()
        .describe('Assign newly raised Tickets to the Project manager.'),
    },
    handler: async (args, { client }) =>
      client.mutate('projects/apply_template.php', {
        project_id: args.project_id,
        project_template_id: args.project_template_id,
        client_id: args.client_id,
        assign_to_manager: toItflowFlag(args.assign_to_manager),
      }),
  }),

  defineTool({
    name: 'itflow_complete_project',
    title: 'Complete Project',
    description:
      'Mark an ITFlow Project complete (ITFlow requires all of its Tickets to be closed/resolved first).',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      project_id: z.number().int().min(1).describe('ID of the Project to complete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('projects/complete.php', {
        project_id: args.project_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_reopen_project',
    title: 'Reopen Project',
    description: 'Reopen a completed ITFlow Project.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      project_id: z.number().int().min(1).describe('ID of the completed Project to reopen.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('projects/reopen.php', {
        project_id: args.project_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_archive_project',
    title: 'Archive Project',
    description: 'Archive an ITFlow Project (reversible via itflow_unarchive_project).',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      project_id: z.number().int().min(1).describe('ID of the Project to archive.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('projects/archive.php', {
        project_id: args.project_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_project',
    title: 'Unarchive Project',
    description: 'Restore an archived ITFlow Project.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      project_id: z.number().int().min(1).describe('ID of the Project to restore.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('projects/unarchive.php', {
        project_id: args.project_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_project',
    title: 'Delete Project',
    description:
      'Permanently delete an archived ITFlow Project (its Tickets remain unlinked). ITFlow requires the Project to be archived first.',
    module: 'support',
    tier: 'destructive',
    inputSchema: {
      project_id: z.number().int().min(1).describe('ID of the archived Project to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('projects/delete.php', {
        project_id: args.project_id,
        client_id: args.client_id,
      }),
  }),
];
