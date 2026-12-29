import { z } from 'zod';
import {
  defineTool,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const vendorContactIdSchema = z.number().int().min(1);

// Unlike most endpoints, vendor_contacts/ treats a supplied client_id of 0 as "a global
// Vendor" and refuses a Client's Vendor, so an omitted client_id must stay omitted.
const vendorClientIdSchema = z
  .number()
  .int()
  .min(0)
  .optional()
  .describe(
    'Client ID the Vendor belongs to (0 for a global/internal Vendor). Must match the Vendor when sent; omit if unknown. Client-restricted API Keys must send it on writes.',
  );

const vendorContactNameSchema = z.string().trim().min(1).max(200);

const vendorContactOptionalFields = {
  vendor_contact_title: z.string().max(200).optional().describe('Job title or role.'),
  vendor_contact_phone_country_code: z
    .string()
    .optional()
    .describe('Numeric dial code for vendor_contact_phone (up to 10 digits).'),
  vendor_contact_phone: z
    .string()
    .optional()
    .describe('Phone number without the dial code (ITFlow keeps digits only).'),
  vendor_contact_extension: z
    .string()
    .optional()
    .describe('Phone extension (ITFlow keeps digits only).'),
  vendor_contact_mobile_country_code: z
    .string()
    .optional()
    .describe('Numeric dial code for vendor_contact_mobile (up to 10 digits).'),
  vendor_contact_mobile: z
    .string()
    .optional()
    .describe('Mobile number without the dial code (ITFlow keeps digits only).'),
  vendor_contact_email: z.string().max(200).optional().describe('Email address.'),
  vendor_contact_primary: z
    .literal(true)
    .optional()
    .describe(
      'Pass true to make this the main contact of the Vendor, replacing the current one. Cannot be unset; make another vendor contact the main one instead.',
    ),
};

type OptionalFieldArgs = z.infer<z.ZodObject<typeof vendorContactOptionalFields>>;

function optionalFieldsBody(args: OptionalFieldArgs) {
  return {
    vendor_contact_title: args.vendor_contact_title,
    vendor_contact_phone_country_code: args.vendor_contact_phone_country_code,
    vendor_contact_phone: args.vendor_contact_phone,
    vendor_contact_extension: args.vendor_contact_extension,
    vendor_contact_mobile_country_code: args.vendor_contact_mobile_country_code,
    vendor_contact_mobile: args.vendor_contact_mobile,
    vendor_contact_email: args.vendor_contact_email,
    vendor_contact_primary: toItflowFlag(args.vendor_contact_primary),
  };
}

export const vendorContactTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_vendor_contacts',
    title: 'List Vendor Contacts',
    description:
      'List the people at a specific ITFlow Vendor, the main contact (vendor_contact_primary 1) first, then by name.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      vendor_id: z.number().int().min(1).describe('ID of the Vendor whose contacts to list.'),
      client_id: vendorClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('vendor_contacts/read.php', {
        vendor_id: args.vendor_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_vendor_contact',
    title: 'Get Vendor Contact',
    description: 'Fetch a single person at an ITFlow Vendor by vendor_contact_id.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      vendor_contact_id: vendorContactIdSchema.describe('ID of the vendor contact to fetch.'),
      client_id: vendorClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'vendor_contacts/read.php',
        { vendor_contact_id: args.vendor_contact_id, client_id: args.client_id },
        'Vendor contact',
      ),
  }),

  defineTool({
    name: 'itflow_create_vendor_contact',
    title: 'Create Vendor Contact',
    description:
      'Add a person to an ITFlow Vendor. The first one added to a Vendor automatically becomes its main contact.',
    module: 'clients',
    tier: 'write',
    inputSchema: {
      vendor_id: z.number().int().min(1).describe('ID of the Vendor to add the person to.'),
      client_id: vendorClientIdSchema,
      vendor_contact_name: vendorContactNameSchema.describe('Name of the person (required).'),
      ...vendorContactOptionalFields,
    },
    handler: async (args, { client }) =>
      client.create('vendor_contacts/create.php', {
        vendor_id: args.vendor_id,
        client_id: args.client_id,
        vendor_contact_name: args.vendor_contact_name,
        ...optionalFieldsBody(args),
      }),
  }),

  defineTool({
    name: 'itflow_update_vendor_contact',
    title: 'Update Vendor Contact',
    description:
      'Update a person at an ITFlow Vendor. Omitted fields keep their current values; an empty string clears an optional text field. ITFlow reports an error when nothing would change.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      vendor_contact_id: vendorContactIdSchema.describe('ID of the vendor contact to update.'),
      client_id: vendorClientIdSchema,
      vendor_contact_name: vendorContactNameSchema
        .optional()
        .describe('Updated name (cannot be blank).'),
      ...vendorContactOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('vendor_contacts/update.php', {
        vendor_contact_id: args.vendor_contact_id,
        client_id: args.client_id,
        vendor_contact_name: args.vendor_contact_name,
        ...optionalFieldsBody(args),
      }),
  }),

  defineTool({
    name: 'itflow_delete_vendor_contact',
    title: 'Delete Vendor Contact',
    description:
      'Permanently delete a person from an ITFlow Vendor. Irreversible, with no archive step; deleting the main contact promotes the earliest added of the rest.',
    module: 'clients',
    tier: 'destructive',
    inputSchema: {
      vendor_contact_id: vendorContactIdSchema.describe(
        'ID of the vendor contact to permanently delete.',
      ),
      client_id: vendorClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('vendor_contacts/delete.php', {
        vendor_contact_id: args.vendor_contact_id,
        client_id: args.client_id,
      }),
  }),
];
