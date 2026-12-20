import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  paginationSchema,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const networkSharedFields = {
  network_description: z.string().optional().describe('Description of the Network.'),
  network_vlan: z.number().int().min(0).optional().describe('VLAN ID (0 for untagged/none).'),
  network_gateway: z.string().optional().describe('Default gateway IP address.'),
  network_primary_dns: z.string().optional().describe('Primary DNS server IP address.'),
  network_secondary_dns: z.string().optional().describe('Secondary DNS server IP address.'),
  network_dhcp_range: z
    .string()
    .optional()
    .describe('DHCP address range (e.g. 192.168.1.100-192.168.1.200).'),
  network_notes: z.string().optional().describe('Free-form notes about the Network.'),
  network_location_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Location ID belonging to the Client (0 for none).'),
};

export const networkTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_networks',
    title: 'List Networks',
    description:
      'List active (non-archived) ITFlow Networks, optionally filtering by client_id or exact network_name.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      network_name: z.string().optional().describe('Exact Network name to filter by.'),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('networks/read.php', {
        client_id: args.client_id,
        network_name: args.network_name,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_network',
    title: 'Get Network',
    description: 'Fetch a single active ITFlow Network by network_id, including its tags.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      network_id: z.number().int().min(1).describe('ID of the Network to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'networks/read.php',
        { network_id: args.network_id, client_id: args.client_id },
        'Network',
      ),
  }),

  defineTool({
    name: 'itflow_create_network',
    title: 'Create Network',
    description: 'Create a new ITFlow Network belonging to a Client.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      network_name: z.string().min(1).describe('Name of the Network (required).'),
      network: z.string().min(1).describe('Network CIDR / subnet (required, e.g. 192.168.1.0/24).'),
      ...networkSharedFields,
    },
    handler: async (args, { client }) =>
      client.create('networks/create.php', {
        client_id: args.client_id,
        network_name: args.network_name,
        network: args.network,
        network_description: args.network_description,
        network_vlan: args.network_vlan,
        network_gateway: args.network_gateway,
        network_primary_dns: args.network_primary_dns,
        network_secondary_dns: args.network_secondary_dns,
        network_dhcp_range: args.network_dhcp_range,
        network_notes: args.network_notes,
        network_location_id: args.network_location_id,
      }),
  }),

  defineTool({
    name: 'itflow_update_network',
    title: 'Update Network',
    description:
      'Update fields on an active ITFlow Network. Omitted fields keep their current values.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      network_id: z.number().int().min(1).describe('ID of the Network to update.'),
      network_name: z.string().min(1).optional().describe('Updated Network name.'),
      network: z.string().min(1).optional().describe('Updated Network CIDR / subnet.'),
      ...networkSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('networks/update.php', {
        client_id: args.client_id,
        network_id: args.network_id,
        network_name: args.network_name,
        network: args.network,
        network_description: args.network_description,
        network_vlan: args.network_vlan,
        network_gateway: args.network_gateway,
        network_primary_dns: args.network_primary_dns,
        network_secondary_dns: args.network_secondary_dns,
        network_dhcp_range: args.network_dhcp_range,
        network_notes: args.network_notes,
        network_location_id: args.network_location_id,
      }),
  }),

  defineTool({
    name: 'itflow_archive_network',
    title: 'Archive Network',
    description: 'Archive an active ITFlow Network (reversible via itflow_unarchive_network).',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      network_id: z.number().int().min(1).describe('ID of the Network to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('networks/archive.php', {
        client_id: args.client_id,
        network_id: args.network_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_network',
    title: 'Unarchive Network',
    description: 'Restore an archived ITFlow Network.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: writeClientIdSchema,
      network_id: z.number().int().min(1).describe('ID of the Network to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('networks/unarchive.php', {
        client_id: args.client_id,
        network_id: args.network_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_network',
    title: 'Delete Network',
    description:
      'Permanently delete an archived ITFlow Network (Asset interfaces remain unlinked). Irreversible; ITFlow requires the Network to be archived first.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: writeClientIdSchema,
      network_id: z.number().int().min(1).describe('ID of the archived Network to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('networks/delete.php', {
        client_id: args.client_id,
        network_id: args.network_id,
      }),
  }),
];
