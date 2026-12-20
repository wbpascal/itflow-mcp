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

const certificateSharedFields = {
  certificate_description: z
    .string()
    .max(500)
    .optional()
    .describe('Description of the Certificate.'),
  certificate_domain: z
    .string()
    .max(200)
    .optional()
    .describe('Host where the Certificate is served, as host or host:port (e.g. www.example.com).'),
  certificate_issued_by: z
    .string()
    .max(200)
    .optional()
    .describe('Certificate issuer / CA (derived automatically when a PEM is given in certificate_public_key).'),
  certificate_expire: isoDateOrEmptySchema.describe(
    'Certificate expiry date (YYYY-MM-DD, or empty string to clear; overridden by PEM when provided).',
  ),
  certificate_public_key: z
    .string()
    .optional()
    .describe('Public X.509 PEM certificate (-----BEGIN CERTIFICATE----- ... -----END CERTIFICATE-----).'),
  certificate_notes: z.string().optional().describe('Free-form notes about the Certificate.'),
  certificate_favorite: z.boolean().optional().describe('Pin/favorite this Certificate.'),
  certificate_domain_ids: z
    .array(z.number().int().min(1))
    .optional()
    .describe(
      'Full list of Client Domain IDs covered by this Certificate (omitted or empty auto-matches Domains from host/SANs).',
    ),
};

export const certificateTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_certificates',
    title: 'List Certificates',
    description:
      'List ITFlow Certificates visible to the API Key Agent, optionally filtering by client_id or exact certificate_name. Includes covered certificate_domain_ids.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      certificate_name: z.string().optional().describe('Exact Certificate name to filter by.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('certificates/read.php', {
        client_id: args.client_id,
        certificate_name: args.certificate_name,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_certificate',
    title: 'Get Certificate',
    description:
      'Fetch a single ITFlow Certificate by certificate_id, including its covered certificate_domain_ids.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      certificate_id: z.number().int().min(1).describe('ID of the Certificate to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'certificates/read.php',
        { certificate_id: args.certificate_id, client_id: args.client_id },
        'Certificate',
      ),
  }),

  defineTool({
    name: 'itflow_create_certificate',
    title: 'Create Certificate',
    description:
      'Create a new ITFlow Certificate belonging to a Client. Provide at least certificate_name, certificate_domain, or a PEM in certificate_public_key.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      certificate_name: z
        .string()
        .max(200)
        .optional()
        .describe('Certificate display name (defaults to host or PEM subject if omitted).'),
      ...certificateSharedFields,
    },
    handler: async (args, { client }) => {
      if (
        !args.certificate_name?.trim() &&
        !args.certificate_domain?.trim() &&
        !args.certificate_public_key?.trim()
      ) {
        throw new Error(
          'Provide at least one of certificate_name, certificate_domain, or certificate_public_key.',
        );
      }
      return client.create('certificates/create.php', {
        client_id: args.client_id,
        certificate_name: args.certificate_name,
        certificate_description: args.certificate_description,
        certificate_domain: args.certificate_domain,
        certificate_issued_by: args.certificate_issued_by,
        certificate_expire: args.certificate_expire,
        certificate_public_key: args.certificate_public_key,
        certificate_notes: args.certificate_notes,
        certificate_favorite: toItflowFlag(args.certificate_favorite),
        certificate_domain_ids: args.certificate_domain_ids,
      });
    },
  }),

  defineTool({
    name: 'itflow_update_certificate',
    title: 'Update Certificate',
    description:
      'Update fields on an active ITFlow Certificate. Omitted fields keep their current values.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      certificate_id: z.number().int().min(1).describe('ID of the Certificate to update.'),
      certificate_name: z
        .string()
        .max(200)
        .optional()
        .describe('Updated Certificate display name.'),
      ...certificateSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('certificates/update.php', {
        client_id: args.client_id,
        certificate_id: args.certificate_id,
        certificate_name: args.certificate_name,
        certificate_description: args.certificate_description,
        certificate_domain: args.certificate_domain,
        certificate_issued_by: args.certificate_issued_by,
        certificate_expire: args.certificate_expire,
        certificate_public_key: args.certificate_public_key,
        certificate_notes: args.certificate_notes,
        certificate_favorite: toItflowFlag(args.certificate_favorite),
        certificate_domain_ids: args.certificate_domain_ids,
      }),
  }),

  defineTool({
    name: 'itflow_archive_certificate',
    title: 'Archive Certificate',
    description:
      'Archive an active ITFlow Certificate (reversible via itflow_unarchive_certificate).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      certificate_id: z.number().int().min(1).describe('ID of the Certificate to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('certificates/archive.php', {
        client_id: args.client_id,
        certificate_id: args.certificate_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_certificate',
    title: 'Unarchive Certificate',
    description: 'Restore an archived ITFlow Certificate.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      certificate_id: z.number().int().min(1).describe('ID of the Certificate to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('certificates/unarchive.php', {
        client_id: args.client_id,
        certificate_id: args.certificate_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_certificate',
    title: 'Delete Certificate',
    description:
      'Permanently delete an archived ITFlow Certificate along with its history and Service links. Irreversible; ITFlow requires the Certificate to be archived first.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      certificate_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the archived Certificate to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('certificates/delete.php', {
        client_id: args.client_id,
        certificate_id: args.certificate_id,
      }),
  }),
];
