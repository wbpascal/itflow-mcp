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

const domainSharedFields = {
  domain_description: z.string().optional().describe('Description of the Domain.'),
  domain_expire: isoDateOrEmptySchema.describe(
    'Expiration date (YYYY-MM-DD, or empty string to clear; ITFlow also refreshes registration/DNS metadata via lookup).',
  ),
  domain_auto_renew: z
    .boolean()
    .optional()
    .describe('Whether the Domain is configured to auto-renew.'),
  domain_notes: z.string().optional().describe('Free-form notes about the Domain.'),
  domain_registrar: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Registrar Vendor ID (Client or global Vendor; 0 for none).'),
  domain_webhost: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Web host Vendor ID (Client or global Vendor; 0 for none).'),
  domain_dnshost: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('DNS host Vendor ID (Client or global Vendor; 0 for none).'),
  domain_mailhost: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Mail host Vendor ID (Client or global Vendor; 0 for none).'),
};

export const domainTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_domains',
    title: 'List Domains',
    description:
      'List active (non-archived) ITFlow Domains, optionally filtering by client_id or exact domain_name.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      domain_name: z.string().optional().describe('Exact Domain name to filter by.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('domains/read.php', {
        client_id: args.client_id,
        domain_name: args.domain_name,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_domain',
    title: 'Get Domain',
    description: 'Fetch a single active ITFlow Domain by domain_id, including its tags.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      domain_id: z.number().int().min(1).describe('ID of the Domain to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'domains/read.php',
        { domain_id: args.domain_id, client_id: args.client_id },
        'Domain',
      ),
  }),

  defineTool({
    name: 'itflow_create_domain',
    title: 'Create Domain',
    description:
      'Create a new ITFlow Domain belonging to a Client (must be unique per Client; ITFlow normalizes the name and populates DNS/WHOIS metadata).',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      domain_name: z.string().min(1).describe('Domain name (required, e.g. example.com).'),
      ...domainSharedFields,
    },
    handler: async (args, { client }) =>
      client.create('domains/create.php', {
        client_id: args.client_id,
        domain_name: args.domain_name,
        domain_description: args.domain_description,
        domain_expire: args.domain_expire,
        domain_auto_renew: toItflowFlag(args.domain_auto_renew),
        domain_notes: args.domain_notes,
        domain_registrar: args.domain_registrar,
        domain_webhost: args.domain_webhost,
        domain_dnshost: args.domain_dnshost,
        domain_mailhost: args.domain_mailhost,
      }),
  }),

  defineTool({
    name: 'itflow_update_domain',
    title: 'Update Domain',
    description:
      'Update fields on an active ITFlow Domain. Omitted fields keep their current values.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      domain_id: z.number().int().min(1).describe('ID of the Domain to update.'),
      domain_name: z.string().min(1).optional().describe('Updated Domain name.'),
      ...domainSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('domains/update.php', {
        client_id: args.client_id,
        domain_id: args.domain_id,
        domain_name: args.domain_name,
        domain_description: args.domain_description,
        domain_expire: args.domain_expire,
        domain_auto_renew: toItflowFlag(args.domain_auto_renew),
        domain_notes: args.domain_notes,
        domain_registrar: args.domain_registrar,
        domain_webhost: args.domain_webhost,
        domain_dnshost: args.domain_dnshost,
        domain_mailhost: args.domain_mailhost,
      }),
  }),

  defineTool({
    name: 'itflow_archive_domain',
    title: 'Archive Domain',
    description: 'Archive an active ITFlow Domain (reversible via itflow_unarchive_domain).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      domain_id: z.number().int().min(1).describe('ID of the Domain to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('domains/archive.php', {
        client_id: args.client_id,
        domain_id: args.domain_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_domain',
    title: 'Unarchive Domain',
    description: 'Restore an archived ITFlow Domain.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      domain_id: z.number().int().min(1).describe('ID of the Domain to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('domains/unarchive.php', {
        client_id: args.client_id,
        domain_id: args.domain_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_domain',
    title: 'Delete Domain',
    description:
      'Permanently delete an archived ITFlow Domain (unlinks it from Services; Certificates remain). Irreversible; ITFlow requires the Domain to be archived first.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      domain_id: z.number().int().min(1).describe('ID of the archived Domain to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('domains/delete.php', {
        client_id: args.client_id,
        domain_id: args.domain_id,
      }),
  }),
];
