import { z } from 'zod';
import { defineTool, optionalWriteClientIdSchema, type ToolDefinition } from '../../tooling.js';

// Giving an approval is excluded by design: ITFlow would record it as the API Key
// Agent's own, so an assistant could request and approve in two calls.
export const taskApprovalTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_request_internal_task_approval',
    title: 'Request Internal Task Approval',
    description:
      'Ask for another Agent to approve an ITFlow Ticket task before it is done. With approval_required_user_id, only that Agent can approve, and they are notified in ITFlow and by email. Without it, any Agent other than the requester can approve, but nobody is notified. The task cannot be completed until the approval is given or deleted. Every call adds another approval, so check the existing ones with itflow_get_ticket_task first. Refused when the task is done or its Ticket is resolved or closed. Returns insert_id (the approval ID) and emailed (how many people were emailed).',
    module: 'support',
    tier: 'write',
    inputSchema: {
      task_id: z.number().int().min(1).describe('ID of the task that needs approval.'),
      client_id: optionalWriteClientIdSchema,
      approval_required_user_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe(
          'ID of the one Agent who has to approve. Omit to let any other Agent approve, without notifying anyone.',
        ),
    },
    handler: async (args, { client }) =>
      client.create('task_approvals/create.php', {
        task_id: args.task_id,
        client_id: args.client_id,
        approval_scope: 'internal',
        approval_type: args.approval_required_user_id === undefined ? 'any' : 'specific',
        approval_required_user_id: args.approval_required_user_id,
      }),
  }),

  defineTool({
    name: 'itflow_request_client_task_approval',
    title: 'Request Client Task Approval',
    description:
      'External Action: Email Contacts of the Client a link to approve or decline an ITFlow Ticket task. The task cannot be completed until the approval is given or deleted. Every call adds another approval and may send another email, so check the existing ones with itflow_get_ticket_task first. Refused when the task is done, its Ticket is resolved or closed, or the Ticket has no Client. Returns insert_id (the approval ID) and emailed (how many people were emailed). If emailed is 0, no matching active Contact has an email address: the task is now blocked and nobody was told, so report this to the user.',
    module: 'support',
    tier: 'external',
    inputSchema: {
      task_id: z.number().int().min(1).describe('ID of the task that needs approval.'),
      client_id: optionalWriteClientIdSchema,
      approval_type: z
        .enum(['any', 'technical', 'billing'])
        .optional()
        .describe(
          "Who is asked: any (default) for the Ticket's Contact, or technical or billing for all of the Client's Contacts with that role.",
        ),
    },
    handler: async (args, { client }) =>
      client.create('task_approvals/create.php', {
        task_id: args.task_id,
        client_id: args.client_id,
        approval_scope: 'client',
        approval_type: args.approval_type ?? 'any',
      }),
  }),

  defineTool({
    name: 'itflow_delete_task_approval',
    title: 'Delete Task Approval',
    description:
      'Permanently delete an approval from an ITFlow Ticket task, whatever its status. This can unblock a task whose approval is pending or declined, so only use it when the user explicitly asks for it.',
    module: 'support',
    tier: 'destructive',
    inputSchema: {
      approval_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the approval to delete, from itflow_get_ticket_task.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('task_approvals/delete.php', {
        approval_id: args.approval_id,
        client_id: args.client_id,
      }),
  }),
];
