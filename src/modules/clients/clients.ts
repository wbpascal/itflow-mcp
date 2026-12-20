import { z } from 'zod';
import {
  defineTool,
  paginationSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const clientMutableFields = {
  client_type: z
    .string()
    .optional()
    .describe('Client business type or category.'),
  client_website: z
    .string()
    .optional()
    .describe('Client website hostname or URL (protocol is stripped by ITFlow).'),
  client_referral: z
    .string()
    .optional()
    .describe('Referral source for the Client.'),
  client_currency_code: z
    .string()
    .optional()
    .describe('Three-letter ISO currency code (e.g. USD, EUR). Defaults to company currency on create.'),
  client_tax_id_number: z
    .string()
    .optional()
    .describe('Tax ID / VAT number for the Client.'),
  client_abbreviation: z
    .string()
    .max(6)
    .optional()
    .describe('Short Client abbreviation (max 6 characters).'),
  client_is_lead: z
    .boolean()
    .optional()
    .describe('Whether the Client is a sales lead.'),
  client_notes: z
    .string()
    .optional()
    .describe('Free-form notes about the Client.'),
};

export const clientTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_clients',
    title: 'List Clients',
    description:
      'List ITFlow Clients visible to the API Key Agent, optionally filtering by exact client_name, with limit/offset pagination.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      client_name: z
        .string()
        .optional()
        .describe('Exact Client name to filter by.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('clients/read.php', {
        client_name: args.client_name,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_client',
    title: 'Get Client',
    description: 'Fetch a single ITFlow Client record by client_id, including its tags.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      client_id: z.number().int().min(1).describe('ID of the Client to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('clients/read.php', { client_id: args.client_id }, 'Client'),
  }),

  defineTool({
    name: 'itflow_create_client',
    title: 'Create Client',
    description:
      'Create a new ITFlow Client. Optionally pass client_rate or client_net_terms to also create a Standard terms contract.',
    module: 'clients',
    tier: 'write',
    inputSchema: {
      client_name: z.string().min(1).describe('Name of the new Client (required).'),
      ...clientMutableFields,
      client_rate: z
        .number()
        .min(0)
        .optional()
        .describe('Optional hourly rate; ITFlow creates a Standard terms contract if non-default.'),
      client_net_terms: z
        .number()
        .int()
        .min(0)
        .max(365)
        .optional()
        .describe('Optional payment net terms in days (0-365).'),
    },
    handler: async (args, { client }) =>
      client.create('clients/create.php', {
        client_name: args.client_name,
        client_type: args.client_type,
        client_website: args.client_website,
        client_referral: args.client_referral,
        client_currency_code: args.client_currency_code,
        client_tax_id_number: args.client_tax_id_number,
        client_abbreviation: args.client_abbreviation,
        client_is_lead: toItflowFlag(args.client_is_lead),
        client_notes: args.client_notes,
        client_rate: args.client_rate,
        client_net_terms: args.client_net_terms,
      }),
  }),

  defineTool({
    name: 'itflow_update_client',
    title: 'Update Client',
    description:
      'Update fields on an existing ITFlow Client. Omitted fields keep their current values.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      client_name: z.string().min(1).optional().describe('Updated Client name.'),
      ...clientMutableFields,
    },
    handler: async (args, { client }) =>
      client.mutate('clients/update.php', {
        client_id: args.client_id,
        client_name: args.client_name,
        client_type: args.client_type,
        client_website: args.client_website,
        client_referral: args.client_referral,
        client_currency_code: args.client_currency_code,
        client_tax_id_number: args.client_tax_id_number,
        client_abbreviation: args.client_abbreviation,
        client_is_lead: toItflowFlag(args.client_is_lead),
        client_notes: args.client_notes,
      }),
  }),

  defineTool({
    name: 'itflow_archive_client',
    title: 'Archive Client',
    description:
      'Archive an active ITFlow Client (reversible via itflow_unarchive_client). Also pauses active recurring invoices for that Client.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('clients/archive.php', { client_id: args.client_id }),
  }),

  defineTool({
    name: 'itflow_unarchive_client',
    title: 'Unarchive Client',
    description: 'Restore an archived ITFlow Client.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('clients/unarchive.php', { client_id: args.client_id }),
  }),

  defineTool({
    name: 'itflow_delete_client',
    title: 'Delete Client',
    description:
      'Permanently delete an archived ITFlow Client. Irreversible; ITFlow requires the Client to be archived first.',
    module: 'clients',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('clients/delete.php', { client_id: args.client_id }),
  }),
];
