import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const frequencySchema = z.enum([
  'Three Days',
  'Weekly',
  'Biweekly',
  'Monthly',
  'Quarterly',
  'Biannually',
  'Annually',
]);

const recurringTicketIdSchema = z.number().int().min(1);

const sharedFields = {
  details: z.string().optional().describe('Body of each raised Ticket (HTML).'),
  priority: z
    .enum(['Low', 'Medium', 'High', 'Urgent'])
    .optional()
    .describe('Priority of each raised Ticket (ITFlow defaults new schedules to Medium).'),
  repeat_on: z
    .string()
    .regex(/^$|^([1-4]|-1)(MO|TU|WE|TH|FR|SA|SU)$/, 'Expected a rule such as 3WE or -1FR')
    .optional()
    .describe(
      'Weekday rule for Monthly to Annually schedules, e.g. "3WE" (third Wednesday) or "-1FR" (last Friday). Must match the weekday of the first/next run date. Empty string repeats on the same date.',
    ),
  billable: z
    .boolean()
    .optional()
    .describe('Whether raised Tickets are billable (requires Modify permission on Sales).'),
  assigned_to: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'Agent user ID raised Tickets are assigned to (0 for unassigned). ITFlow notifies and emails a newly assigned Agent.',
    ),
  contact_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Contact ID belonging to the Client (0 for none).'),
  asset_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Primary Asset ID belonging to the Client (0 for none).'),
  asset_ids: z
    .array(z.number().int().min(1))
    .optional()
    .describe('Additional Asset IDs belonging to the Client (replaces the existing list when sent).'),
  category_id: z.number().int().min(0).optional().describe('Ticket category ID (0 for none).'),
  ticket_template_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Ticket template ID (0 for none).'),
  fill_ins: z
    .record(z.string(), z.string())
    .optional()
    .describe('Template fill-in answers as {"Placeholder": "value"}.'),
  tasks: z
    .array(
      z.union([
        z.string().min(1),
        z.object({
          name: z.string().min(1).max(255).describe('Task name.'),
          estimate: z.number().int().min(0).optional().describe('Estimated minutes.'),
        }),
      ]),
    )
    .max(100)
    .optional()
    .describe(
      'Up to 100 tasks, each a name or {name, estimate} (replaces the existing list when sent).',
    ),
};

type SharedArgs = z.infer<z.ZodObject<typeof sharedFields>>;

function sharedBody(args: SharedArgs) {
  return {
    details: args.details,
    priority: args.priority,
    repeat_on: args.repeat_on,
    billable: toItflowFlag(args.billable),
    assigned_to: args.assigned_to,
    contact_id: args.contact_id,
    asset_id: args.asset_id,
    asset_ids: args.asset_ids,
    category_id: args.category_id,
    ticket_template_id: args.ticket_template_id,
    fill_ins: args.fill_ins,
    tasks: args.tasks,
  };
}

export const recurringTicketTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_recurring_tickets',
    title: 'List Recurring Tickets',
    description:
      'List ITFlow Recurring Tickets (including paused ones, which have recurring_ticket_paused_at set), optionally filtered by client_id.',
    module: 'support',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('recurring_tickets/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_recurring_ticket',
    title: 'Get Recurring Ticket',
    description:
      'Fetch a single ITFlow Recurring Ticket by recurring_ticket_id, including its tasks, additional Assets, and template fill-ins.',
    module: 'support',
    tier: 'read',
    inputSchema: {
      recurring_ticket_id: recurringTicketIdSchema.describe('ID of the Recurring Ticket to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'recurring_tickets/read.php',
        { recurring_ticket_id: args.recurring_ticket_id, client_id: args.client_id },
        'Recurring Ticket',
      ),
  }),

  defineTool({
    name: 'itflow_create_recurring_ticket',
    title: 'Create Recurring Ticket',
    description:
      'Schedule an ITFlow Ticket to be raised repeatedly for a Client. Raises nothing immediately; scheduled runs may later email the Client when ITFlow Client notifications are on.',
    module: 'support',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      subject: z
        .string()
        .min(1)
        .max(500)
        .optional()
        .describe('Subject of each raised Ticket (required unless ticket_template_id is set).'),
      frequency: frequencySchema.describe('How often a Ticket is raised.'),
      start_date: isoDateSchema.describe(
        'First run date (YYYY-MM-DD, today or later; defaults to today).',
      ),
      ...sharedFields,
    },
    handler: async (args, { client }) => {
      if (!args.subject && !args.ticket_template_id) {
        throw new Error('Provide subject, or a ticket_template_id that supplies one.');
      }
      return client.create('recurring_tickets/create.php', {
        client_id: args.client_id,
        subject: args.subject,
        frequency: args.frequency,
        start_date: args.start_date,
        ...sharedBody(args),
      });
    },
  }),

  defineTool({
    name: 'itflow_update_recurring_ticket',
    title: 'Update Recurring Ticket',
    description:
      'Update fields on an ITFlow Recurring Ticket. Omitted fields keep their current values; moving next_date re-anchors the schedule to that day.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      recurring_ticket_id: recurringTicketIdSchema.describe(
        'ID of the Recurring Ticket to update.',
      ),
      client_id: optionalWriteClientIdSchema,
      subject: z.string().min(1).max(500).optional().describe('Updated subject.'),
      frequency: frequencySchema.optional().describe('Updated frequency.'),
      next_date: isoDateSchema.describe('Next run date (YYYY-MM-DD, today or later).'),
      ...sharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_tickets/update.php', {
        recurring_ticket_id: args.recurring_ticket_id,
        client_id: args.client_id ?? 0,
        subject: args.subject,
        frequency: args.frequency,
        next_date: args.next_date,
        ...sharedBody(args),
      }),
  }),

  defineTool({
    name: 'itflow_set_recurring_ticket_status',
    title: 'Set Recurring Ticket Status',
    description:
      'Pause or resume (activate) an ITFlow Recurring Ticket. Runs missed while paused are not raised on resume.',
    module: 'support',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      recurring_ticket_id: recurringTicketIdSchema.describe(
        'ID of the Recurring Ticket to pause or resume.',
      ),
      client_id: optionalWriteClientIdSchema,
      status: z
        .enum(['active', 'paused'])
        .describe('Target status: "active" to resume or "paused" to pause.'),
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_tickets/status.php', {
        recurring_ticket_id: args.recurring_ticket_id,
        client_id: args.client_id ?? 0,
        status: args.status === 'active' ? 1 : 0,
      }),
  }),

  defineTool({
    name: 'itflow_raise_recurring_ticket_now',
    title: 'Raise Recurring Ticket Now',
    description:
      'External Action: Raise the next Ticket of an ITFlow Recurring Ticket immediately, emailing the Client when ITFlow Client notifications are on. Replaces the next scheduled run, which moves on.',
    module: 'support',
    tier: 'external',
    inputSchema: {
      recurring_ticket_id: recurringTicketIdSchema.describe(
        'ID of the Recurring Ticket to raise now.',
      ),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_tickets/raise.php', {
        recurring_ticket_id: args.recurring_ticket_id,
        client_id: args.client_id ?? 0,
      }),
  }),

  defineTool({
    name: 'itflow_delete_recurring_ticket',
    title: 'Delete Recurring Ticket',
    description:
      'Permanently delete an ITFlow Recurring Ticket along with its tasks and additional Asset links. Tickets it already raised are kept.',
    module: 'support',
    tier: 'destructive',
    inputSchema: {
      recurring_ticket_id: recurringTicketIdSchema.describe(
        'ID of the Recurring Ticket to permanently delete.',
      ),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('recurring_tickets/delete.php', {
        recurring_ticket_id: args.recurring_ticket_id,
        client_id: args.client_id ?? 0,
      }),
  }),
];
