import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const tripOptionalFields = {
  trip_miles: z
    .number()
    .positive()
    .optional()
    .describe(
      'One-way distance (doubled when round_trip is true; required unless both odometer readings are provided).',
    ),
  trip_date: isoDateSchema.describe('Date of the Trip (YYYY-MM-DD; defaults to today).'),
  trip_source: z
    .string()
    .optional()
    .describe('Starting address (defaults to driver office / company address).'),
  round_trip: z.boolean().optional().describe('When true, marks the Trip as round-trip.'),
  trip_start_odometer: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Starting odometer reading (whole number).'),
  trip_end_odometer: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Ending odometer reading (whole number).'),
  client_id: optionalWriteClientIdSchema,
  trip_location_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Client Location ID visited (0 for none).'),
  trip_ticket_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Linked Ticket ID (0 for none).'),
  trip_user_id: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Agent user ID who drove (defaults to the API Key Agent).'),
  trip_own_vehicle: z
    .boolean()
    .optional()
    .describe('When true, indicates the Agent drove their personal vehicle for reimbursement.'),
  trip_billable: z
    .boolean()
    .optional()
    .describe('When true, marks the Trip as billable to the Client.'),
};

export const tripTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_trips',
    title: 'List Trips',
    description:
      'List ITFlow mileage Trips visible to the API Key Agent, optionally filtered by client_id, user_id (driver Agent), or date range (from/to).',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      user_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Filter Trips by driver Agent user ID.'),
      from: isoDateSchema.describe('Return Trips driven on or after this date (YYYY-MM-DD).'),
      to: isoDateSchema.describe('Return Trips driven on or before this date (YYYY-MM-DD).'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('trips/read.php', {
        client_id: args.client_id,
        user_id: args.user_id,
        from: args.from,
        to: args.to,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_trip',
    title: 'Get Trip',
    description: 'Fetch a single ITFlow Trip by trip_id.',
    module: 'ops',
    tier: 'read',
    inputSchema: {
      trip_id: z.number().int().min(1).describe('ID of the Trip to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'trips/read.php',
        { trip_id: args.trip_id, client_id: args.client_id },
        'Trip',
      ),
  }),

  defineTool({
    name: 'itflow_create_trip',
    title: 'Create Trip',
    description:
      'Log a new ITFlow mileage Trip (provide trip_miles, or both trip_start_odometer and trip_end_odometer).',
    module: 'ops',
    tier: 'write',
    inputSchema: {
      trip_destination: z.string().min(1).describe('Destination address or place (required).'),
      trip_purpose: z.string().min(1).describe('Purpose of the Trip (required).'),
      ...tripOptionalFields,
    },
    handler: async (args, { client }) => {
      const hasOdometer =
        args.trip_start_odometer !== undefined && args.trip_end_odometer !== undefined;
      if (args.trip_miles === undefined && !hasOdometer) {
        throw new Error(
          'Provide either trip_miles or both trip_start_odometer and trip_end_odometer.',
        );
      }
      return client.create('trips/create.php', {
        trip_destination: args.trip_destination,
        trip_purpose: args.trip_purpose,
        trip_miles: args.trip_miles,
        trip_date: args.trip_date,
        trip_source: args.trip_source,
        round_trip: toItflowFlag(args.round_trip),
        trip_start_odometer: args.trip_start_odometer,
        trip_end_odometer: args.trip_end_odometer,
        client_id: args.client_id,
        trip_location_id: args.trip_location_id,
        trip_ticket_id: args.trip_ticket_id,
        trip_user_id: args.trip_user_id,
        trip_own_vehicle: toItflowFlag(args.trip_own_vehicle),
        trip_billable: toItflowFlag(args.trip_billable),
      });
    },
  }),

  defineTool({
    name: 'itflow_update_trip',
    title: 'Update Trip',
    description:
      'Update fields on an existing ITFlow Trip. Omitted fields keep their current values.',
    module: 'ops',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      trip_id: z.number().int().min(1).describe('ID of the Trip to update.'),
      trip_destination: z.string().min(1).optional().describe('Updated destination.'),
      trip_purpose: z.string().min(1).optional().describe('Updated purpose.'),
      ...tripOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('trips/update.php', {
        trip_id: args.trip_id,
        trip_destination: args.trip_destination,
        trip_purpose: args.trip_purpose,
        trip_miles: args.trip_miles,
        trip_date: args.trip_date,
        trip_source: args.trip_source,
        round_trip: toItflowFlag(args.round_trip),
        trip_start_odometer: args.trip_start_odometer,
        trip_end_odometer: args.trip_end_odometer,
        client_id: args.client_id,
        trip_location_id: args.trip_location_id,
        trip_ticket_id: args.trip_ticket_id,
        trip_user_id: args.trip_user_id,
        trip_own_vehicle: toItflowFlag(args.trip_own_vehicle),
        trip_billable: toItflowFlag(args.trip_billable),
      }),
  }),

  defineTool({
    name: 'itflow_delete_trip',
    title: 'Delete Trip',
    description:
      'Permanently delete an ITFlow Trip (blocked if reimbursed or already billed on an Invoice). Irreversible.',
    module: 'ops',
    tier: 'destructive',
    inputSchema: {
      trip_id: z.number().int().min(1).describe('ID of the Trip to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('trips/delete.php', {
        trip_id: args.trip_id,
        client_id: args.client_id,
      }),
  }),
];
