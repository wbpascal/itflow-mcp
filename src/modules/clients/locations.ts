import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  paginationSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const locationOptionalFields = {
  location_description: z.string().optional().describe('Description of the Location.'),
  location_country: z.string().optional().describe('Country name or code.'),
  location_address: z.string().optional().describe('Street address.'),
  location_city: z.string().optional().describe('City.'),
  location_state: z.string().optional().describe('State, province, or region.'),
  location_zip: z.string().optional().describe('Postal / ZIP code.'),
  location_hours: z.string().optional().describe('Operating hours at this Location.'),
  location_notes: z.string().optional().describe('Free-form notes about the Location.'),
  location_primary: z
    .boolean()
    .optional()
    .describe('Mark as the Client primary Location (clears previous primary on create).'),
};

export const locationTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_locations',
    title: 'List Locations',
    description:
      'List active (non-archived) ITFlow Locations, optionally filtered by client_id.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('locations/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_location',
    title: 'Get Location',
    description: 'Fetch a single active ITFlow Location by location_id, including its tags.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      location_id: z.number().int().min(1).describe('ID of the Location to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'locations/read.php',
        { location_id: args.location_id, client_id: args.client_id },
        'Location',
      ),
  }),

  defineTool({
    name: 'itflow_create_location',
    title: 'Create Location',
    description: 'Create a new Location belonging to a Client.',
    module: 'clients',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      location_name: z.string().min(1).describe('Name of the Location (required).'),
      ...locationOptionalFields,
    },
    handler: async (args, { client }) =>
      client.create('locations/create.php', {
        client_id: args.client_id,
        location_name: args.location_name,
        location_description: args.location_description,
        location_country: args.location_country,
        location_address: args.location_address,
        location_city: args.location_city,
        location_state: args.location_state,
        location_zip: args.location_zip,
        location_hours: args.location_hours,
        location_notes: args.location_notes,
        location_primary: toItflowFlag(args.location_primary),
      }),
  }),

  defineTool({
    name: 'itflow_update_location',
    title: 'Update Location',
    description: 'Update an active ITFlow Location. Omitted fields keep their current values.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      location_id: z.number().int().min(1).describe('ID of the Location to update.'),
      location_name: z.string().min(1).optional().describe('Updated Location name.'),
      ...locationOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('locations/update.php', {
        client_id: args.client_id,
        location_id: args.location_id,
        location_name: args.location_name,
        location_description: args.location_description,
        location_country: args.location_country,
        location_address: args.location_address,
        location_city: args.location_city,
        location_state: args.location_state,
        location_zip: args.location_zip,
        location_hours: args.location_hours,
        location_notes: args.location_notes,
        location_primary: toItflowFlag(args.location_primary),
      }),
  }),

  defineTool({
    name: 'itflow_archive_location',
    title: 'Archive Location',
    description: 'Archive an active ITFlow Location (reversible via itflow_unarchive_location).',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      location_id: z.number().int().min(1).describe('ID of the Location to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('locations/archive.php', {
        client_id: args.client_id,
        location_id: args.location_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_location',
    title: 'Unarchive Location',
    description: 'Restore an archived ITFlow Location.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      location_id: z.number().int().min(1).describe('ID of the Location to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('locations/unarchive.php', {
        client_id: args.client_id,
        location_id: args.location_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_location',
    title: 'Delete Location',
    description:
      'Permanently delete an archived ITFlow Location. Irreversible; ITFlow requires the Location to be archived first.',
    module: 'clients',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      location_id: z.number().int().min(1).describe('ID of the archived Location to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('locations/delete.php', {
        client_id: args.client_id,
        location_id: args.location_id,
      }),
  }),
];
