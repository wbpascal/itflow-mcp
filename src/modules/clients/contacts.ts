import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  paginationSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const contactOptionalFields = {
  contact_title: z.string().optional().describe('Job title of the Contact.'),
  contact_department: z.string().optional().describe('Department of the Contact.'),
  contact_email_alt: z.string().optional().describe('Alternate email address.'),
  contact_phone_country_code: z
    .string()
    .optional()
    .describe('Numeric dial code for contact_phone (e.g. "1", "49").'),
  contact_phone: z.string().optional().describe('Office phone number.'),
  contact_extension: z.string().optional().describe('Phone extension.'),
  contact_mobile_country_code: z
    .string()
    .optional()
    .describe('Numeric dial code for contact_mobile.'),
  contact_mobile: z.string().optional().describe('Mobile phone number.'),
  contact_notes: z.string().optional().describe('Free-form notes about the Contact.'),
  contact_primary: z
    .boolean()
    .optional()
    .describe('Mark as the Client primary Contact (replaces existing primary Contact on create).'),
  contact_important: z
    .boolean()
    .optional()
    .describe('Mark Contact as important / VIP.'),
  contact_billing: z
    .boolean()
    .optional()
    .describe('Mark Contact as a billing Contact.'),
  contact_technical: z
    .boolean()
    .optional()
    .describe('Mark Contact as a technical Contact.'),
  contact_location_ids: z
    .array(z.number().int().min(1))
    .optional()
    .describe('Full list of Location IDs where this Contact works (replaces existing links when provided).'),
};

export const contactTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_contacts',
    title: 'List Contacts',
    description:
      'List ITFlow Contacts, optionally filtered by client_id, contact_email, or contact_phone_or_mobile.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      contact_email: z
        .string()
        .optional()
        .describe('Exact primary or alternate email address to look up.'),
      contact_phone_or_mobile: z
        .string()
        .optional()
        .describe('Phone or mobile number to look up.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('contacts/read.php', {
        client_id: args.client_id,
        contact_email: args.contact_email,
        contact_phone_or_mobile: args.contact_phone_or_mobile,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_contact',
    title: 'Get Contact',
    description: 'Fetch a single ITFlow Contact by contact_id, including its tags and linked Locations.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      contact_id: z.number().int().min(1).describe('ID of the Contact to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'contacts/read.php',
        { contact_id: args.contact_id, client_id: args.client_id },
        'Contact',
      ),
  }),

  defineTool({
    name: 'itflow_create_contact',
    title: 'Create Contact',
    description:
      'Create a new Contact belonging to a Client. Email must be unique within the Client.',
    module: 'clients',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      contact_name: z.string().min(1).describe('Full name of the Contact (required).'),
      contact_email: z.string().min(1).describe('Primary email address of the Contact (required).'),
      ...contactOptionalFields,
    },
    handler: async (args, { client }) =>
      client.create('contacts/create.php', {
        client_id: args.client_id,
        contact_name: args.contact_name,
        contact_email: args.contact_email,
        contact_title: args.contact_title,
        contact_department: args.contact_department,
        contact_email_alt: args.contact_email_alt,
        contact_phone_country_code: args.contact_phone_country_code,
        contact_phone: args.contact_phone,
        contact_extension: args.contact_extension,
        contact_mobile_country_code: args.contact_mobile_country_code,
        contact_mobile: args.contact_mobile,
        contact_notes: args.contact_notes,
        contact_primary: toItflowFlag(args.contact_primary),
        contact_important: toItflowFlag(args.contact_important),
        contact_billing: toItflowFlag(args.contact_billing),
        contact_technical: toItflowFlag(args.contact_technical),
        contact_location_ids: args.contact_location_ids,
      }),
  }),

  defineTool({
    name: 'itflow_update_contact',
    title: 'Update Contact',
    description: 'Update an existing Contact. Omitted fields keep their current values.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      contact_id: z.number().int().min(1).describe('ID of the Contact to update.'),
      contact_name: z.string().min(1).optional().describe('Updated full name.'),
      contact_email: z.string().min(1).optional().describe('Updated primary email.'),
      ...contactOptionalFields,
    },
    handler: async (args, { client }) =>
      client.mutate('contacts/update.php', {
        client_id: args.client_id,
        contact_id: args.contact_id,
        contact_name: args.contact_name,
        contact_email: args.contact_email,
        contact_title: args.contact_title,
        contact_department: args.contact_department,
        contact_email_alt: args.contact_email_alt,
        contact_phone_country_code: args.contact_phone_country_code,
        contact_phone: args.contact_phone,
        contact_extension: args.contact_extension,
        contact_mobile_country_code: args.contact_mobile_country_code,
        contact_mobile: args.contact_mobile,
        contact_notes: args.contact_notes,
        contact_primary: toItflowFlag(args.contact_primary),
        contact_important: toItflowFlag(args.contact_important),
        contact_billing: toItflowFlag(args.contact_billing),
        contact_technical: toItflowFlag(args.contact_technical),
        contact_location_ids: args.contact_location_ids,
      }),
  }),

  defineTool({
    name: 'itflow_archive_contact',
    title: 'Archive Contact',
    description: 'Archive an active ITFlow Contact (reversible via itflow_unarchive_contact).',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      contact_id: z.number().int().min(1).describe('ID of the Contact to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('contacts/archive.php', {
        client_id: args.client_id,
        contact_id: args.contact_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_contact',
    title: 'Unarchive Contact',
    description: 'Restore an archived ITFlow Contact.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      contact_id: z.number().int().min(1).describe('ID of the Contact to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('contacts/unarchive.php', {
        client_id: args.client_id,
        contact_id: args.contact_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_contact',
    title: 'Delete Contact',
    description:
      'Permanently delete an archived ITFlow Contact. Irreversible; ITFlow requires the Contact to be archived first.',
    module: 'clients',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      contact_id: z.number().int().min(1).describe('ID of the archived Contact to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('contacts/delete.php', {
        client_id: args.client_id,
        contact_id: args.contact_id,
      }),
  }),
];
