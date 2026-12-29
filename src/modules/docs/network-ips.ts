import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  type ToolDefinition,
} from '../../tooling.js';

const ipSharedFields = {
  ip_type: z
    .enum(['Static', 'Reservation', 'Reserved', 'Virtual'])
    .optional()
    .describe(
      'Static (set on the device itself), Reservation (DHCP reservation for one device, needs ip_mac), Reserved (held back, do not hand out) or Virtual (floating address such as VRRP or a load balancer).',
    ),
  ip_hostname: z.string().optional().describe('Hostname using the address (empty string for none).'),
  ip_mac: z
    .string()
    .optional()
    .describe(
      'MAC address, six pairs like 00:1A:2B:3C:4D:5E (empty string for none, which a Reservation does not allow).',
    ),
  ip_description: z
    .string()
    .optional()
    .describe('Description of the address (empty string for none).'),
};

export const networkIpTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_network_ips',
    title: 'List Network IPs',
    description:
      'List the IP addresses documented on one ITFlow Network, lowest first. Addresses set on Asset interfaces are separate records; see itflow_list_asset_interfaces.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      network_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the Network whose addresses to list (required).'),
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('network_ips/read.php', {
        network_id: args.network_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_network_ip',
    title: 'Get Network IP',
    description:
      'Fetch a single documented IP address by ip_id (the record ID, not the address itself).',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      ip_id: z.number().int().min(1).describe('ID of the documented address to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'network_ips/read.php',
        { ip_id: args.ip_id, client_id: args.client_id },
        'Network IP',
      ),
  }),

  defineTool({
    name: 'itflow_create_network_ip',
    title: 'Create Network IP',
    description:
      "Document an IP address on an ITFlow Network, or a run of up to 256 IPv4 addresses with ip_range_end. An address must be inside the Network's subnet and not documented on it yet: a single one is refused otherwise, a run skips those and fails only when none can be added. A Reservation needs ip_mac and cannot be a range. Returns insert_id (the first one of a run), added and skipped.",
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      network_id: z.number().int().min(1).describe('ID of the Network (required).'),
      ip_address: z
        .string()
        .trim()
        .min(1)
        .describe(
          'The IPv4 or IPv6 address, or the first of a run (required). The host part alone (e.g. 20 in a /24) is filled out from an IPv4 subnet.',
        ),
      ip_range_end: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe(
          'Last address of a run starting at ip_address (IPv4 only, at most 256 addresses). The other fields apply to every address in it.',
        ),
      ...ipSharedFields,
    },
    handler: async (args, { client }) => {
      if (args.ip_type === 'Reservation') {
        if (args.ip_range_end) {
          throw new Error(
            'A Reservation is for one device and cannot be a range: omit ip_range_end and add reservations one at a time.',
          );
        }
        if (!args.ip_mac?.trim()) {
          throw new Error('A Reservation requires ip_mac, the MAC address it is reserved for.');
        }
      }
      return client.create('network_ips/create.php', {
        client_id: args.client_id,
        network_id: args.network_id,
        ip_address: args.ip_address,
        ip_range_end: args.ip_range_end,
        ip_type: args.ip_type,
        ip_hostname: args.ip_hostname,
        ip_mac: args.ip_mac,
        ip_description: args.ip_description,
      });
    },
  }),

  defineTool({
    name: 'itflow_update_network_ip',
    title: 'Update Network IP',
    description:
      'Update one documented IP address. Omitted fields keep their current values. A new address must be inside the same Network and not documented on it yet; an address cannot be moved to another Network. Changing ip_type to Reservation needs a MAC, sent or already recorded.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      ip_id: z.number().int().min(1).describe('ID of the documented address to update.'),
      ip_address: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe('Updated address (the host part alone is filled out from an IPv4 subnet).'),
      ...ipSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('network_ips/update.php', {
        client_id: args.client_id,
        ip_id: args.ip_id,
        ip_address: args.ip_address,
        ip_type: args.ip_type,
        ip_hostname: args.ip_hostname,
        ip_mac: args.ip_mac,
        ip_description: args.ip_description,
      }),
  }),

  defineTool({
    name: 'itflow_delete_network_ip',
    title: 'Delete Network IP',
    description:
      'Permanently remove one documented IP address from its ITFlow Network. Irreversible, and there is no archive step. Asset interfaces using the address are not changed.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      ip_id: z.number().int().min(1).describe('ID of the documented address to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('network_ips/delete.php', {
        client_id: args.client_id,
        ip_id: args.ip_id,
      }),
  }),
];
