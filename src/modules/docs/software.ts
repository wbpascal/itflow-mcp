import { z } from 'zod';
import {
  defineTool,
  isoDateOrEmptySchema,
  isoDateSchema,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const softwareSharedFields = {
  software_version: z.string().max(200).optional().describe('Software version string.'),
  software_description: z.string().optional().describe('Description of the Software.'),
  software_type: z
    .string()
    .max(200)
    .optional()
    .describe('Software category/type (e.g. SaaS, Desktop, Operating System).'),
  software_license_type: z
    .string()
    .max(200)
    .optional()
    .describe('Licensing model (e.g. Per User, Per Device, Site, Volume).'),
  software_key: z.string().max(200).optional().describe('Primary Software activation/product key.'),
  software_seats: z
    .union([z.number().int().min(0), z.literal('')])
    .optional()
    .describe('Total purchased seats (whole number, or empty string for unlimited).'),
  software_purchase_reference: z
    .string()
    .max(200)
    .optional()
    .describe('Order, PO, or invoice reference for the Software purchase.'),
  software_purchase: isoDateOrEmptySchema.describe(
    'Purchase date (YYYY-MM-DD, or empty string to clear).',
  ),
  software_expire: isoDateOrEmptySchema.describe(
    'Expiration / renewal date (YYYY-MM-DD, or empty string to clear).',
  ),
  software_notes: z.string().optional().describe('Free-form notes about the Software.'),
  software_favorite: z.boolean().optional().describe('Pin/favorite this Software record.'),
  software_vendor_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Vendor ID belonging to the Client (0 for none).'),
};

export const softwareTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_software',
    title: 'List Software',
    description:
      'List active (non-archived) ITFlow Software records, optionally filtering by client_id, software_key, or software_name. Filtering by type is not supported; each record includes software_type, so page through the list and pick matches.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      software_key: z
        .string()
        .optional()
        .describe('Exact primary or secondary Software key to look up.'),
      software_name: z.string().optional().describe('Exact Software name to filter by.'),
      // No software_type filter: software/read.php runs it through intval(), so a named type
      // such as "SaaS" matches nothing and looks like an empty list. Add it once that is fixed.
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('software/read.php', {
        client_id: args.client_id,
        software_key: args.software_key,
        software_name: args.software_name,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_software',
    title: 'Get Software',
    description: 'Fetch a single active ITFlow Software record by software_id, including its tags.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      software_id: z.number().int().min(1).describe('ID of the Software record to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'software/read.php',
        { software_id: args.software_id, client_id: args.client_id },
        'Software',
      ),
  }),

  defineTool({
    name: 'itflow_create_software',
    title: 'Create Software',
    description:
      'Create a new ITFlow Software record belonging to a Client. Optionally pass software_keys to attach additional per-seat keys.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      software_name: z.string().min(1).max(200).describe('Name of the Software (required).'),
      ...softwareSharedFields,
      software_keys: z
        .union([z.string(), z.array(z.string().min(1))])
        .optional()
        .describe('Additional Software keys (array of keys or newline-separated string).'),
    },
    handler: async (args, { client }) =>
      client.create('software/create.php', {
        client_id: args.client_id,
        software_name: args.software_name,
        software_version: args.software_version,
        software_description: args.software_description,
        software_type: args.software_type,
        software_license_type: args.software_license_type,
        software_key: args.software_key,
        software_seats: args.software_seats,
        software_purchase_reference: args.software_purchase_reference,
        software_purchase: args.software_purchase,
        software_expire: args.software_expire,
        software_notes: args.software_notes,
        software_favorite: toItflowFlag(args.software_favorite),
        software_vendor_id: args.software_vendor_id,
        software_keys: Array.isArray(args.software_keys)
          ? args.software_keys.join('\n')
          : args.software_keys,
      }),
  }),

  defineTool({
    name: 'itflow_update_software',
    title: 'Update Software',
    description:
      'Update fields on an active ITFlow Software record. Omitted fields keep their current values.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      software_id: z.number().int().min(1).describe('ID of the Software record to update.'),
      software_name: z.string().min(1).max(200).optional().describe('Updated Software name.'),
      ...softwareSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('software/update.php', {
        client_id: args.client_id,
        software_id: args.software_id,
        software_name: args.software_name,
        software_version: args.software_version,
        software_description: args.software_description,
        software_type: args.software_type,
        software_license_type: args.software_license_type,
        software_key: args.software_key,
        software_seats: args.software_seats,
        software_purchase_reference: args.software_purchase_reference,
        software_purchase: args.software_purchase,
        software_expire: args.software_expire,
        software_notes: args.software_notes,
        software_favorite: toItflowFlag(args.software_favorite),
        software_vendor_id: args.software_vendor_id,
      }),
  }),

  defineTool({
    name: 'itflow_renew_software',
    title: 'Renew Software',
    description:
      'Renew an ITFlow Software record by extending its expiration date by a term (1m, 3m, 6m, 1y, 2y, 3y) or setting an explicit renew_date, optionally recording a purchase_reference. Returns the new software_expire date.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      software_id: z.number().int().min(1).describe('ID of the Software record to renew.'),
      client_id: optionalWriteClientIdSchema,
      renew_term: z
        .enum(['1m', '3m', '6m', '1y', '2y', '3y'])
        .optional()
        .describe(
          'Renewal term to add from current expiration (or today if expired/unset): 1m, 3m, 6m, 1y, 2y, or 3y.',
        ),
      renew_date: isoDateSchema.describe(
        'Explicit new renewal/expiration date (YYYY-MM-DD; overrides renew_term when both are sent).',
      ),
      purchase_reference: z
        .string()
        .max(200)
        .optional()
        .describe('Optional order or invoice reference for this renewal.'),
    },
    handler: async (args, { client }) => {
      if (!args.renew_term && !args.renew_date) {
        throw new Error(
          'Provide either renew_term (1m, 3m, 6m, 1y, 2y, 3y) or renew_date (YYYY-MM-DD).',
        );
      }
      return client.mutate('software/renew.php', {
        software_id: args.software_id,
        client_id: args.client_id,
        renew_term: args.renew_term,
        renew_date: args.renew_date,
        purchase_reference: args.purchase_reference,
      });
    },
  }),

  defineTool({
    name: 'itflow_set_software_seats',
    title: 'Set Software Seats',
    description:
      'Assign seat holders on an ITFlow Software record by replacing its Asset and/or Contact seat lists. Omitting asset_ids or contact_ids leaves that list unchanged; returns added, removed, and any seat-count warning.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      software_id: z.number().int().min(1).describe('ID of the Software record.'),
      client_id: optionalWriteClientIdSchema,
      asset_ids: z
        .array(z.number().int().min(1))
        .optional()
        .describe('Full list of active Client Asset IDs holding seats (empty array clears Asset seats).'),
      contact_ids: z
        .array(z.number().int().min(1))
        .optional()
        .describe(
          'Full list of active Client Contact IDs holding seats (empty array clears Contact seats).',
        ),
    },
    handler: async (args, { client }) => {
      if (args.asset_ids === undefined && args.contact_ids === undefined) {
        throw new Error('Provide at least one of asset_ids or contact_ids.');
      }
      return client.mutate('software/seats.php', {
        software_id: args.software_id,
        client_id: args.client_id,
        asset_ids: args.asset_ids,
        contact_ids: args.contact_ids,
      });
    },
  }),

  defineTool({
    name: 'itflow_archive_software',
    title: 'Archive Software',
    description:
      'Archive an active ITFlow Software record (reversible via itflow_unarchive_software).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      software_id: z.number().int().min(1).describe('ID of the Software record to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('software/archive.php', {
        client_id: args.client_id,
        software_id: args.software_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_software',
    title: 'Unarchive Software',
    description: 'Restore an archived ITFlow Software record.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      software_id: z.number().int().min(1).describe('ID of the Software record to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('software/unarchive.php', {
        client_id: args.client_id,
        software_id: args.software_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_software',
    title: 'Delete Software',
    description:
      'Permanently delete an archived ITFlow Software record along with its seats, keys, and links. Irreversible; ITFlow requires the Software to be archived first.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      software_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the archived Software record to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('software/delete.php', {
        client_id: args.client_id,
        software_id: args.software_id,
      }),
  }),
];
