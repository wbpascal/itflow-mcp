import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  requiredIsoDateSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const eventDateTimeSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?$/,
    'Expected "YYYY-MM-DD HH:MM" (or "YYYY-MM-DD" for an all-day event)',
  );

const eventOptionalFields = {
  event_end: eventDateTimeSchema
    .optional()
    .describe('Event end ("YYYY-MM-DD HH:MM", or "YYYY-MM-DD" for all-day; defaults to +1 hour).'),
  event_all_day: z
    .boolean()
    .optional()
    .describe('When true, marks the event as an all-day event.'),
  event_location: z.string().optional().describe('Free-text event location.'),
  event_location_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Client Location ID for the event (0 for none).'),
  event_description: z.string().optional().describe('Event description / notes.'),
  event_repeat_interval: z
    .number()
    .int()
    .min(1)
    .max(99)
    .optional()
    .describe('Recurrence interval (1 to 99).'),
  event_repeat_until: isoDateSchema.describe('Last day of a repeating event (YYYY-MM-DD).'),
  event_repeat_by_day: z
    .string()
    .optional()
    .describe(
      'Weekday rule for Month/Year repeats (e.g. "3WE" for third Wednesday, "-1FR" for last Friday, or "" for same date).',
    ),
  attendee_user_ids: z
    .array(z.number().int().min(1))
    .optional()
    .describe('ITFlow Agent user IDs attending the event.'),
  attendee_contact_ids: z
    .array(z.number().int().min(1))
    .optional()
    .describe('Client Contact IDs attending the event.'),
  attendee_emails: z
    .array(z.string().email())
    .optional()
    .describe('Additional guest email addresses attending the event.'),
};

export const calendarTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_calendars',
    title: 'List Calendars',
    description:
      'List ITFlow Calendars (IDs, names, and colors), optionally including archived Calendars.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      archived: z
        .boolean()
        .optional()
        .describe('When true, include archived Calendars in results.'),
    },
    handler: async (args, { client }) =>
      client.list('calendars/read.php', {
        archived: toItflowFlag(args.archived),
      }),
  }),

  defineTool({
    name: 'itflow_get_calendar',
    title: 'Get Calendar',
    description: 'Fetch a single ITFlow Calendar by calendar_id.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      calendar_id: z.number().int().min(1).describe('ID of the Calendar to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('calendars/read.php', { calendar_id: args.calendar_id }, 'Calendar'),
  }),

  defineTool({
    name: 'itflow_list_events',
    title: 'List Calendar Events',
    description:
      'List ITFlow Calendar Events visible to the API Key Agent, optionally filtered by calendar_id, client_id, or date range (from/to).',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      calendar_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Filter Events to a specific Calendar ID.'),
      client_id: optionalClientIdSchema,
      from: isoDateSchema.describe('Return Events starting on or after this date (YYYY-MM-DD).'),
      to: isoDateSchema.describe('Return Events starting on or before this date (YYYY-MM-DD).'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('events/read.php', {
        calendar_id: args.calendar_id,
        client_id: args.client_id,
        from: args.from,
        to: args.to,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_event',
    title: 'Get Calendar Event',
    description: 'Fetch a single ITFlow Calendar Event by event_id, including its attendees.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      event_id: z.number().int().min(1).describe('ID of the Calendar Event to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'events/read.php',
        { event_id: args.event_id, client_id: args.client_id },
        'Calendar Event',
      ),
  }),

  defineTool({
    name: 'itflow_create_event',
    title: 'Create Calendar Event',
    description:
      'Create an ITFlow Calendar Event without emailing calendar invitations (always sends send_invites=0; use itflow_send_event_invites to email attendees).',
    module: 'ops',
    tier: 'write',
    inputSchema: {
      event_title: z.string().min(1).describe('Title of the Calendar Event (required).'),
      event_calendar_id: z.number().int().min(1).describe('Target Calendar ID (required).'),
      event_start: eventDateTimeSchema.describe(
        'Event start ("YYYY-MM-DD HH:MM", or "YYYY-MM-DD" with event_all_day=true).',
      ),
      client_id: optionalWriteClientIdSchema,
      event_repeat: z
        .enum(['Day', 'Week', 'Month', 'Year'])
        .optional()
        .describe('Optional recurrence frequency: Day, Week, Month, or Year.'),
      ...eventOptionalFields,
    },
    handler: async (args, { client }) =>
      client.create('events/create.php', {
        event_title: args.event_title,
        event_calendar_id: args.event_calendar_id,
        event_start: args.event_start,
        event_end: args.event_end,
        event_all_day: toItflowFlag(args.event_all_day),
        client_id: args.client_id,
        event_location: args.event_location,
        event_location_id: args.event_location_id,
        event_description: args.event_description,
        event_repeat: args.event_repeat,
        event_repeat_interval: args.event_repeat_interval,
        event_repeat_until: args.event_repeat_until,
        event_repeat_by_day: args.event_repeat_by_day,
        attendee_user_ids: args.attendee_user_ids,
        attendee_contact_ids: args.attendee_contact_ids,
        attendee_emails: args.attendee_emails,
        send_invites: 0,
      }),
  }),

  defineTool({
    name: 'itflow_update_event',
    title: 'Update Calendar Event',
    description:
      'Update fields on an ITFlow Calendar Event without emailing attendees (always sends send_invites=0). Omitted fields keep their current values.',
    module: 'ops',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      event_id: z.number().int().min(1).describe('ID of the Calendar Event to update.'),
      client_id: optionalWriteClientIdSchema,
      event_title: z.string().min(1).optional().describe('Updated Event title.'),
      event_calendar_id: z.number().int().min(1).optional().describe('Updated Calendar ID.'),
      event_start: eventDateTimeSchema.optional().describe('Updated Event start.'),
      event_repeat: z
        .enum(['', 'Day', 'Week', 'Month', 'Year'])
        .optional()
        .describe('Updated recurrence frequency ("" for one-time, or Day, Week, Month, Year).'),
      ...eventOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('events/update.php', {
        event_id: args.event_id,
        client_id: args.client_id,
        event_title: args.event_title,
        event_calendar_id: args.event_calendar_id,
        event_start: args.event_start,
        event_end: args.event_end,
        event_all_day: toItflowFlag(args.event_all_day),
        event_location: args.event_location,
        event_location_id: args.event_location_id,
        event_description: args.event_description,
        event_repeat: args.event_repeat,
        event_repeat_interval: args.event_repeat_interval,
        event_repeat_until: args.event_repeat_until,
        event_repeat_by_day: args.event_repeat_by_day,
        attendee_user_ids: args.attendee_user_ids,
        attendee_contact_ids: args.attendee_contact_ids,
        attendee_emails: args.attendee_emails,
        send_invites: 0,
      }),
  }),

  defineTool({
    name: 'itflow_send_event_invites',
    title: 'Send Calendar Event Invites',
    description:
      'External Action: Email calendar invitations (and updates to previously invited attendees) for an ITFlow Calendar Event.',
    module: 'ops',
    tier: 'external',
    inputSchema: {
      event_id: z.number().int().min(1).describe('ID of the Calendar Event whose invites to send.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('events/send.php', {
        event_id: args.event_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_skip_event_occurrence',
    title: 'Skip Repeating Event Occurrence',
    description:
      'External Action: Skip a single date of a repeating Calendar Event and email an updated calendar invite to any attendees previously sent an invite.',
    module: 'ops',
    tier: 'external',
    idempotent: true,
    inputSchema: {
      event_id: z.number().int().min(1).describe('ID of the repeating Calendar Event.'),
      date: requiredIsoDateSchema.describe('Date occurrence to skip (YYYY-MM-DD).'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('events/skip.php', {
        event_id: args.event_id,
        date: args.date,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_event',
    title: 'Delete Calendar Event',
    description:
      'Permanently delete an ITFlow Calendar Event and its attendees (emails cancellation notices to any previously invited attendees). Irreversible.',
    module: 'ops',
    tier: 'destructive',
    inputSchema: {
      event_id: z.number().int().min(1).describe('ID of the Calendar Event to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('events/delete.php', {
        event_id: args.event_id,
        client_id: args.client_id,
      }),
  }),
];
