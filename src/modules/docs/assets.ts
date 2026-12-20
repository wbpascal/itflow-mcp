import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalClientIdSchema,
  paginationSchema,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const assetSpecValueSchema = z.union([z.string(), z.number(), z.boolean()]);

const assetSharedFields = {
  asset_description: z.string().optional().describe('Description of the Asset.'),
  asset_type: z
    .string()
    .optional()
    .describe('Asset type (e.g. Server, Laptop, Desktop, Firewall, Switch, Virtual Machine).'),
  asset_make: z.string().optional().describe('Asset manufacturer / make.'),
  asset_model: z.string().optional().describe('Asset model.'),
  asset_serial: z.string().optional().describe('Serial number.'),
  asset_os: z.string().optional().describe('Operating system.'),
  asset_ip: z
    .string()
    .optional()
    .describe('Primary network interface IP address (stored on the primary asset_interface).'),
  asset_mac: z
    .string()
    .optional()
    .describe('Primary network interface MAC address (stored on the primary asset_interface).'),
  asset_uri: z.string().optional().describe('Primary management or reference URI.'),
  asset_status: z
    .string()
    .optional()
    .describe('Asset lifecycle status (e.g. Deployed, Ready to Deploy, Out for Repair, Retired).'),
  asset_purchase_date: isoDateSchema.describe('Purchase date (YYYY-MM-DD).'),
  asset_warranty_expire: isoDateSchema.describe('Warranty expiration date (YYYY-MM-DD).'),
  asset_install_date: isoDateSchema.describe('Installation date (YYYY-MM-DD).'),
  asset_notes: z.string().optional().describe('Free-form notes about the Asset.'),
  asset_vendor_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Vendor ID belonging to the Client (0 for none).'),
  asset_location_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Location ID belonging to the Client (0 for none).'),
  asset_network_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Network ID belonging to the Client for the primary interface (0 for none).'),
  asset_contact_ids: z
    .array(z.number().int().min(1))
    .optional()
    .describe('Full list of Client Contact IDs assigned to this Asset (replaces existing links when provided).'),
  asset_specs: z
    .record(z.string(), assetSpecValueSchema)
    .optional()
    .describe('Type-specific hardware/system spec key-value pairs (on update, empty string clears a key).'),
};

export const assetTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_assets',
    title: 'List Assets',
    description:
      'List ITFlow Assets visible to the API Key Agent, optionally filtering by client_id or one lookup field (asset_type, asset_name, asset_serial, asset_mac, asset_uri, or asset_uri_2). Includes tags, specs, RMM info, and assigned Contacts.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      asset_type: z.string().optional().describe('Exact Asset type to filter by.'),
      asset_name: z.string().optional().describe('Exact Asset name to filter by.'),
      asset_serial: z.string().optional().describe('Exact Asset serial number to filter by.'),
      asset_mac: z
        .string()
        .optional()
        .describe('Exact primary interface MAC address to filter by.'),
      asset_uri: z.string().optional().describe('Exact primary Asset URI to filter by.'),
      asset_uri_2: z.string().optional().describe('Exact secondary Asset URI to filter by.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('assets/read.php', {
        client_id: args.client_id,
        asset_type: args.asset_type,
        asset_name: args.asset_name,
        asset_serial: args.asset_serial,
        asset_mac: args.asset_mac,
        asset_uri: args.asset_uri,
        asset_uri_2: args.asset_uri_2,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_asset',
    title: 'Get Asset',
    description:
      'Fetch a single ITFlow Asset by asset_id, including its tags, specs, RMM links, and assigned Contact IDs.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      asset_id: z.number().int().min(1).describe('ID of the Asset to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'assets/read.php',
        { asset_id: args.asset_id, client_id: args.client_id },
        'Asset',
      ),
  }),

  defineTool({
    name: 'itflow_create_asset',
    title: 'Create Asset',
    description:
      'Create a new ITFlow Asset belonging to a Client, along with its primary network interface, Contact assignments, and optional type-specific specs.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      asset_name: z.string().min(1).describe('Name of the Asset (required).'),
      ...assetSharedFields,
    },
    handler: async (args, { client }) =>
      client.create('assets/create.php', {
        client_id: args.client_id,
        asset_name: args.asset_name,
        asset_description: args.asset_description,
        asset_type: args.asset_type,
        asset_make: args.asset_make,
        asset_model: args.asset_model,
        asset_serial: args.asset_serial,
        asset_os: args.asset_os,
        asset_ip: args.asset_ip,
        asset_mac: args.asset_mac,
        asset_uri: args.asset_uri,
        asset_status: args.asset_status,
        asset_purchase_date: args.asset_purchase_date,
        asset_warranty_expire: args.asset_warranty_expire,
        asset_install_date: args.asset_install_date,
        asset_notes: args.asset_notes,
        asset_vendor_id: args.asset_vendor_id,
        asset_location_id: args.asset_location_id,
        asset_network_id: args.asset_network_id,
        asset_contact_ids: args.asset_contact_ids,
        asset_specs: args.asset_specs,
      }),
  }),

  defineTool({
    name: 'itflow_update_asset',
    title: 'Update Asset',
    description:
      'Update fields on an existing ITFlow Asset and its primary network interface. Omitted fields keep their current values.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      asset_id: z.number().int().min(1).describe('ID of the Asset to update.'),
      asset_name: z.string().min(1).optional().describe('Updated Asset name.'),
      asset_uri_2: z.string().optional().describe('Secondary management or reference URI.'),
      ...assetSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('assets/update.php', {
        client_id: args.client_id,
        asset_id: args.asset_id,
        asset_name: args.asset_name,
        asset_description: args.asset_description,
        asset_type: args.asset_type,
        asset_make: args.asset_make,
        asset_model: args.asset_model,
        asset_serial: args.asset_serial,
        asset_os: args.asset_os,
        asset_ip: args.asset_ip,
        asset_mac: args.asset_mac,
        asset_uri: args.asset_uri,
        asset_uri_2: args.asset_uri_2,
        asset_status: args.asset_status,
        asset_purchase_date: args.asset_purchase_date,
        asset_warranty_expire: args.asset_warranty_expire,
        asset_install_date: args.asset_install_date,
        asset_notes: args.asset_notes,
        asset_vendor_id: args.asset_vendor_id,
        asset_location_id: args.asset_location_id,
        asset_network_id: args.asset_network_id,
        asset_contact_ids: args.asset_contact_ids,
        asset_specs: args.asset_specs,
      }),
  }),

  defineTool({
    name: 'itflow_archive_asset',
    title: 'Archive Asset',
    description: 'Archive an active ITFlow Asset (reversible via itflow_unarchive_asset).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      asset_id: z.number().int().min(1).describe('ID of the Asset to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('assets/archive.php', {
        client_id: args.client_id,
        asset_id: args.asset_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_asset',
    title: 'Unarchive Asset',
    description: 'Restore an archived ITFlow Asset.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      asset_id: z.number().int().min(1).describe('ID of the Asset to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('assets/unarchive.php', {
        client_id: args.client_id,
        asset_id: args.asset_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_asset',
    title: 'Delete Asset',
    description:
      'Permanently delete an ITFlow Asset along with its interfaces, rack placements, and RMM link. Irreversible.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      asset_id: z.number().int().min(1).describe('ID of the Asset to permanently delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('assets/delete.php', {
        client_id: args.client_id,
        asset_id: args.asset_id,
      }),
  }),
];
