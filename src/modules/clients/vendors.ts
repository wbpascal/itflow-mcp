import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  type ToolDefinition,
} from '../../tooling.js';

const vendorOptionalFields = {
  vendor_description: z.string().optional().describe('Description of the Vendor.'),
  vendor_account_number: z.string().optional().describe('Account number with the Vendor.'),
  vendor_phone_country_code: z
    .string()
    .optional()
    .describe('Numeric dial code for vendor_phone.'),
  vendor_phone: z.string().optional().describe('Vendor phone number.'),
  vendor_extension: z.string().optional().describe('Phone extension.'),
  vendor_email: z.string().optional().describe('Vendor support/contact email.'),
  vendor_website: z
    .string()
    .optional()
    .describe('Vendor website URL/domain (protocol is stripped by ITFlow).'),
  vendor_status_page: z.string().optional().describe('Vendor status page URL/domain.'),
  vendor_portal: z.string().optional().describe('Vendor portal URL/domain.'),
  vendor_hours: z.string().optional().describe('Vendor operating/support hours.'),
  vendor_sla: z.string().optional().describe('Vendor SLA details.'),
  vendor_code: z.string().optional().describe('Vendor support code / PIN.'),
  vendor_notes: z.string().optional().describe('Free-form notes about the Vendor.'),
};

export const vendorTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_vendors',
    title: 'List Vendors',
    description:
      'List active (non-archived) ITFlow Vendors, optionally filtered by client_id (use 0 for global/internal Vendors).',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('vendors/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_vendor',
    title: 'Get Vendor',
    description: 'Fetch a single active ITFlow Vendor by vendor_id, including its tags.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      vendor_id: z.number().int().min(1).describe('ID of the Vendor to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'vendors/read.php',
        { vendor_id: args.vendor_id, client_id: args.client_id },
        'Vendor',
      ),
  }),

  defineTool({
    name: 'itflow_create_vendor',
    title: 'Create Vendor',
    description:
      'Create a new ITFlow Vendor for a Client (or global/internal when client_id is 0 or omitted).',
    module: 'clients',
    tier: 'write',
    inputSchema: {
      vendor_name: z.string().min(1).describe('Name of the Vendor (required).'),
      client_id: optionalWriteClientIdSchema,
      ...vendorOptionalFields,
    },
    handler: async (args, { client }) =>
      client.create('vendors/create.php', {
        vendor_name: args.vendor_name,
        client_id: args.client_id ?? 0,
        vendor_description: args.vendor_description,
        vendor_account_number: args.vendor_account_number,
        vendor_phone_country_code: args.vendor_phone_country_code,
        vendor_phone: args.vendor_phone,
        vendor_extension: args.vendor_extension,
        vendor_email: args.vendor_email,
        vendor_website: args.vendor_website,
        vendor_status_page: args.vendor_status_page,
        vendor_portal: args.vendor_portal,
        vendor_hours: args.vendor_hours,
        vendor_sla: args.vendor_sla,
        vendor_code: args.vendor_code,
        vendor_notes: args.vendor_notes,
      }),
  }),

  defineTool({
    name: 'itflow_update_vendor',
    title: 'Update Vendor',
    description: 'Update an active ITFlow Vendor. Omitted fields keep their current values.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      vendor_id: z.number().int().min(1).describe('ID of the Vendor to update.'),
      client_id: optionalWriteClientIdSchema,
      vendor_name: z.string().min(1).optional().describe('Updated Vendor name.'),
      ...vendorOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('vendors/update.php', {
        vendor_id: args.vendor_id,
        client_id: args.client_id ?? 0,
        vendor_name: args.vendor_name,
        vendor_description: args.vendor_description,
        vendor_account_number: args.vendor_account_number,
        vendor_phone_country_code: args.vendor_phone_country_code,
        vendor_phone: args.vendor_phone,
        vendor_extension: args.vendor_extension,
        vendor_email: args.vendor_email,
        vendor_website: args.vendor_website,
        vendor_status_page: args.vendor_status_page,
        vendor_portal: args.vendor_portal,
        vendor_hours: args.vendor_hours,
        vendor_sla: args.vendor_sla,
        vendor_code: args.vendor_code,
        vendor_notes: args.vendor_notes,
      }),
  }),

  defineTool({
    name: 'itflow_archive_vendor',
    title: 'Archive Vendor',
    description: 'Archive an active ITFlow Vendor (reversible via itflow_unarchive_vendor).',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      vendor_id: z.number().int().min(1).describe('ID of the Vendor to archive.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('vendors/archive.php', {
        vendor_id: args.vendor_id,
        client_id: args.client_id ?? 0,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_vendor',
    title: 'Unarchive Vendor',
    description: 'Restore an archived ITFlow Vendor.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      vendor_id: z.number().int().min(1).describe('ID of the Vendor to restore.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('vendors/unarchive.php', {
        vendor_id: args.vendor_id,
        client_id: args.client_id ?? 0,
      }),
  }),

  defineTool({
    name: 'itflow_delete_vendor',
    title: 'Delete Vendor',
    description:
      'Permanently delete an archived ITFlow Vendor. Irreversible; ITFlow requires the Vendor to be archived first and rejects deletion if expenses are booked to it.',
    module: 'clients',
    tier: 'destructive',
    inputSchema: {
      vendor_id: z.number().int().min(1).describe('ID of the archived Vendor to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('vendors/delete.php', {
        vendor_id: args.vendor_id,
        client_id: args.client_id ?? 0,
      }),
  }),
];
