import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const interfaceSharedFields = {
  interface_type: z
    .string()
    .optional()
    .describe(
      'Name of an active network_interface Category, in any case (e.g. Ethernet, SFP+, Fiber, WiFi; empty string for none). An unknown type is refused with the list of valid ones.',
    ),
  interface_ip: z
    .string()
    .optional()
    .describe(
      "IP address, DHCP, or empty string for none. Must be inside the interface's Network when that has a subnet.",
    ),
  interface_network_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("ID of one of the Asset's Client's Networks (0 for none)."),
  interface_mac: z
    .string()
    .optional()
    .describe('MAC address, six pairs like 00:1A:2B:3C:4D:5E (empty string for none).'),
  interface_nat_ip: z.string().optional().describe('NAT IP address (empty string for none).'),
  interface_ipv6: z.string().optional().describe('IPv6 address (empty string for none).'),
  interface_vlans: z
    .string()
    .optional()
    .describe(
      'VLANs as text, e.g. "10", "Tagged 10,20" or "Trunk all (native 1)" (empty string for none).',
    ),
  interface_description: z
    .string()
    .optional()
    .describe('Description of the interface (empty string for none).'),
  interface_notes: z
    .string()
    .optional()
    .describe('Free-form notes about the interface (empty string for none).'),
  interface_primary: z
    .boolean()
    .optional()
    .describe(
      "true makes this the Asset's primary interface in place of the current one. false changes nothing: to move the primary, set true on another interface.",
    ),
  connected_to: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "interface_id this one is plugged into: an active interface on another active Asset of the same Client. Replaces any connection either end has now. 0 means unplugged.",
    ),
};

export const assetInterfaceTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_asset_interfaces',
    title: 'List Asset Interfaces',
    description:
      'List all ports and network cards of one ITFlow Asset, primary first, each with its Network and connected_to (the interface and Asset at the other end, or null). Always returns the complete list: ITFlow does not page this endpoint.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      asset_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Asset whose interfaces to list (required).'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) => {
      const result = await client.list('asset_interfaces/read.php', {
        asset_id: args.asset_id,
        client_id: args.client_id,
      });
      // read.php ignores limit and offset, so whatever came back is everything. Without this,
      // an Asset with 50 or more ports would report has_more and be fetched again forever.
      return { ...result, limit: result.count, offset: 0, has_more: false };
    },
  }),

  defineTool({
    name: 'itflow_get_asset_interface',
    title: 'Get Asset Interface',
    description:
      'Fetch a single ITFlow Asset interface by interface_id, including its Network and connected_to (the interface and Asset at the other end, or null).',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      interface_id: z.number().int().min(1).describe('ID of the interface to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'asset_interfaces/read.php',
        { interface_id: args.interface_id, client_id: args.client_id },
        'Asset interface',
      ),
  }),

  defineTool({
    name: 'itflow_create_asset_interface',
    title: 'Create Asset Interface',
    description:
      "Add a port or network card to an ITFlow Asset. The name must be new on that Asset, and the Asset's first interface always becomes its primary. Returns insert_id and warnings, such as the address also being on another device; the interface is saved despite warnings.",
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      asset_id: z.number().int().min(1).describe('ID of the Asset to add the interface to (required).'),
      interface_name: z
        .string()
        .trim()
        .min(1)
        .describe('Name or port number of the interface (required).'),
      ...interfaceSharedFields,
    },
    handler: async (args, { client }) =>
      client.create('asset_interfaces/create.php', {
        client_id: args.client_id,
        asset_id: args.asset_id,
        interface_name: args.interface_name,
        interface_type: args.interface_type,
        interface_ip: args.interface_ip,
        interface_network_id: args.interface_network_id,
        interface_mac: args.interface_mac,
        interface_nat_ip: args.interface_nat_ip,
        interface_ipv6: args.interface_ipv6,
        interface_vlans: args.interface_vlans,
        interface_description: args.interface_description,
        interface_notes: args.interface_notes,
        interface_primary: toItflowFlag(args.interface_primary),
        connected_to: args.connected_to,
      }),
  }),

  defineTool({
    name: 'itflow_update_asset_interface',
    title: 'Update Asset Interface',
    description:
      'Update an ITFlow Asset interface. Omitted fields keep their current values. connected_to plugs it into another interface, 0 unplugs it. When moving it to another Network, also send an interface_ip that fits the new subnet. Returns warnings, such as the address also being on another device; the change is saved despite warnings.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      interface_id: z.number().int().min(1).describe('ID of the interface to update.'),
      interface_name: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe('Updated name or port number, unique on the Asset.'),
      ...interfaceSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('asset_interfaces/update.php', {
        client_id: args.client_id,
        interface_id: args.interface_id,
        interface_name: args.interface_name,
        interface_type: args.interface_type,
        interface_ip: args.interface_ip,
        interface_network_id: args.interface_network_id,
        interface_mac: args.interface_mac,
        interface_nat_ip: args.interface_nat_ip,
        interface_ipv6: args.interface_ipv6,
        interface_vlans: args.interface_vlans,
        interface_description: args.interface_description,
        interface_notes: args.interface_notes,
        interface_primary: toItflowFlag(args.interface_primary),
        connected_to: args.connected_to,
      }),
  }),

  defineTool({
    name: 'itflow_delete_asset_interface',
    title: 'Delete Asset Interface',
    description:
      "Permanently delete an ITFlow Asset interface along with its connection; the interface at the other end stays, unplugged. Irreversible, and there is no archive step. Deleting the primary interface leaves the Asset without one until another is made primary.",
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      interface_id: z.number().int().min(1).describe('ID of the interface to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('asset_interfaces/delete.php', {
        client_id: args.client_id,
        interface_id: args.interface_id,
      }),
  }),
];
