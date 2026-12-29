import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const taskIdSchema = z.number().int().min(1);
const taskNameSchema = z.string().trim().min(1).max(255);
const estimateSchema = z.number().int().min(0).optional();

export const ticketTaskTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_ticket_tasks',
    title: 'List Ticket Tasks',
    description:
      'List every task on a specific ITFlow Ticket in checklist order, each with its approvals (pending, approved, or declined). Always returns the full list; ITFlow does not paginate it.',
    module: 'support',
    tier: 'read',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket whose tasks to list.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) => {
      const result = await client.list('tasks/read.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id,
      });
      // tasks/read.php ignores limit/offset, so the full list is always here and
      // the has_more that client.list infers from its default limit would be wrong.
      return { ...result, limit: Math.max(result.limit, result.count), has_more: false };
    },
  }),

  defineTool({
    name: 'itflow_get_ticket_task',
    title: 'Get Ticket Task',
    description: 'Fetch a single ITFlow Ticket task by task_id, including its approvals.',
    module: 'support',
    tier: 'read',
    inputSchema: {
      task_id: taskIdSchema.describe('ID of the task to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'tasks/read.php',
        { task_id: args.task_id, client_id: args.client_id },
        'Ticket task',
      ),
  }),

  defineTool({
    name: 'itflow_create_ticket_task',
    title: 'Create Ticket Task',
    description:
      'Add a task to the end of the checklist on an ITFlow Ticket. Refused once the Ticket is resolved or closed.',
    module: 'support',
    tier: 'write',
    inputSchema: {
      ticket_id: z.number().int().min(1).describe('ID of the Ticket to add the task to.'),
      client_id: optionalWriteClientIdSchema,
      task_name: taskNameSchema.describe('Name of the task (required, up to 255 characters).'),
      task_completion_estimate: estimateSchema.describe(
        'Estimated minutes to complete the task (default 0).',
      ),
    },
    handler: async (args, { client }) =>
      client.create('tasks/create.php', {
        ticket_id: args.ticket_id,
        client_id: args.client_id,
        task_name: args.task_name,
        task_completion_estimate: args.task_completion_estimate,
      }),
  }),

  defineTool({
    name: 'itflow_update_ticket_task',
    title: 'Update Ticket Task',
    description:
      'Update the name, position, or estimate of an ITFlow Ticket task (at least one is required). Omitted fields keep their current values. Refused once the Ticket is resolved or closed.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      task_id: taskIdSchema.describe('ID of the task to update.'),
      client_id: optionalWriteClientIdSchema,
      task_name: taskNameSchema
        .optional()
        .describe('Updated task name (up to 255 characters; cannot be blank).'),
      task_order: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          'Sort position in the checklist, lowest first. Other tasks are not renumbered; ties sort by task_id.',
        ),
      task_completion_estimate: estimateSchema.describe(
        'Updated estimate in minutes (0 for none).',
      ),
    },
    handler: async (args, { client }) => {
      if (
        args.task_name === undefined &&
        args.task_order === undefined &&
        args.task_completion_estimate === undefined
      ) {
        throw new Error(
          'Provide at least one of task_name, task_order, or task_completion_estimate.',
        );
      }
      return client.mutate('tasks/update.php', {
        task_id: args.task_id,
        client_id: args.client_id,
        task_name: args.task_name,
        task_order: args.task_order,
        task_completion_estimate: args.task_completion_estimate,
      });
    },
  }),

  defineTool({
    name: 'itflow_complete_ticket_task',
    title: 'Complete Ticket Task',
    description:
      'Mark an ITFlow Ticket task done (reversible via itflow_reopen_ticket_task). Refused if it is already done, has a pending or declined approval, or its Ticket is closed; a resolved Ticket is allowed.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      task_id: taskIdSchema.describe('ID of the task to mark done.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('tasks/complete.php', {
        task_id: args.task_id,
        client_id: args.client_id,
        completed: 1,
      }),
  }),

  defineTool({
    name: 'itflow_reopen_ticket_task',
    title: 'Reopen Ticket Task',
    description:
      'Mark a completed ITFlow Ticket task not done again. Refused if it is not done or its Ticket is closed; a resolved Ticket is allowed.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      task_id: taskIdSchema.describe('ID of the completed task to mark not done.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('tasks/complete.php', {
        task_id: args.task_id,
        client_id: args.client_id,
        completed: 0,
      }),
  }),

  defineTool({
    name: 'itflow_delete_ticket_task',
    title: 'Delete Ticket Task',
    description:
      'Permanently delete an ITFlow Ticket task along with its approvals. Refused once the Ticket is resolved or closed.',
    module: 'support',
    tier: 'destructive',
    inputSchema: {
      task_id: taskIdSchema.describe('ID of the task to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('tasks/delete.php', {
        task_id: args.task_id,
        client_id: args.client_id,
      }),
  }),
];
