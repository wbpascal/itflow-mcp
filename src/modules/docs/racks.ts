import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  toItflowFlag,
  writeClientIdSchema,
  type ToolDefinition,
} from '../../tooling.js';

const rackTypeSchema = z
  .string()
  .trim()
  .min(1)
  .describe(
    'Name of an active rack_type Category, in any case (e.g. 4-Post Enclosed Cabinet, Wall-Mount Open, Other). An unknown type is refused with the list of valid ones.',
  );

const rackHeightSchema = z.number().int().min(1).max(70);

const rackSharedFields = {
  rack_units_descending: z
    .boolean()
    .optional()
    .describe('true when U1 is at the top of the Rack, false when it is at the bottom.'),
  rack_model: z.string().optional().describe('Rack model (empty string for none).'),
  rack_depth: z.string().optional().describe('Rack depth as text (empty string for none).'),
  rack_power_capacity: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Power capacity in watts (0 for none).'),
  rack_location_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Location ID belonging to the Client (0 for none).'),
  rack_physical_location: z
    .string()
    .optional()
    .describe('Where the Rack stands, as text (empty string for none).'),
  rack_description: z
    .string()
    .optional()
    .describe('Description of the Rack (empty string for none).'),
  rack_notes: z
    .string()
    .optional()
    .describe('Free-form notes about the Rack (empty string for none).'),
};

const rackUnitSharedFields = {
  asset_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "Asset mounted here: one of the Rack's Client's Assets, not racked anywhere else (0 for none, which needs unit_device).",
    ),
  unit_device: z
    .string()
    .optional()
    .describe('Name of the item. Required when it is not an Asset, e.g. a patch panel or shelf.'),
  unit_type: z
    .enum([
      'Device',
      'Patch Panel',
      'Cable Management',
      'Shelf',
      'PDU',
      'UPS',
      'KVM / Console',
      'Blanking Panel',
    ])
    .optional()
    .describe('Kind of item when it is not an Asset (default Device). Not kept for an Asset.'),
  unit_start_number: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Lowest rack unit the item takes. Required unless it goes in a holder.'),
  unit_height: z
    .number()
    .int()
    .min(1)
    .max(70)
    .optional()
    .describe('How many rack units the item takes (1 on create if omitted).'),
  unit_face: z
    .enum(['front', 'rear'])
    .optional()
    .describe('Side of the Rack the item is mounted on (front on create if omitted).'),
  unit_full_depth: z
    .boolean()
    .optional()
    .describe('true when the item takes both the front and the rear (false on create if omitted).'),
  unit_slots: z
    .number()
    .int()
    .min(0)
    .max(24)
    .optional()
    .describe(
      'Makes the item a holder (bracket, shelf or chassis) with this many devices side by side; 0 when it holds none. An item in a holder cannot be a holder itself.',
    ),
  unit_parent_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "unit_id of the holder in the same Rack this item goes in (0 for directly in the Rack, which needs a free unit_start_number when taking an item out of a holder). In a holder, the item takes the holder's units, face and depth, so unit_start_number, unit_height, unit_face and unit_full_depth are ignored.",
    ),
  unit_position: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Slot in the holder, 1 being the first (0 for the first free one).'),
  unit_power_watts: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Power draw in watts (0 for none).'),
  unit_notes: z
    .string()
    .optional()
    .describe('Notes about the item, cut to 255 characters (empty string for none).'),
};

export const rackTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_racks',
    title: 'List Racks',
    description:
      'List ITFlow Racks, optionally for one Client. Archived Racks are included; they have rack_archived_at set. What is mounted in a Rack is not included: use itflow_get_rack.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('racks/read.php', {
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_rack',
    title: 'Get Rack',
    description:
      'Fetch a single ITFlow Rack by rack_id, archived or not, with everything mounted in it as units, from U1 up. This is the only way to read rack units and their unit_id. An item inside a holder has unit_parent_id (the holder) and unit_position (its slot).',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      rack_id: z.number().int().min(1).describe('ID of the Rack to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get('racks/read.php', { rack_id: args.rack_id, client_id: args.client_id }, 'Rack'),
  }),

  defineTool({
    name: 'itflow_create_rack',
    title: 'Create Rack',
    description:
      'Document a new Rack for an active ITFlow Client. Mount items in it with itflow_create_rack_unit. Photos can only be added in ITFlow.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: writeClientIdSchema,
      rack_name: z.string().trim().min(1).describe('Name of the Rack (required).'),
      rack_type: rackTypeSchema,
      rack_units: rackHeightSchema.describe('Height of the Rack in units, 1 to 70 (required).'),
      ...rackSharedFields,
    },
    handler: async (args, { client }) =>
      client.create('racks/create.php', {
        client_id: args.client_id,
        rack_name: args.rack_name,
        rack_type: args.rack_type,
        rack_units: args.rack_units,
        rack_units_descending: toItflowFlag(args.rack_units_descending),
        rack_model: args.rack_model,
        rack_depth: args.rack_depth,
        rack_power_capacity: args.rack_power_capacity,
        rack_location_id: args.rack_location_id,
        rack_physical_location: args.rack_physical_location,
        rack_description: args.rack_description,
        rack_notes: args.rack_notes,
      }),
  }),

  defineTool({
    name: 'itflow_update_rack',
    title: 'Update Rack',
    description:
      'Update fields on an ITFlow Rack; send at least one. Omitted fields keep their current values. A Rack cannot be made shorter than the highest item mounted in it, or moved to another Client.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      rack_id: z.number().int().min(1).describe('ID of the Rack to update.'),
      rack_name: z.string().trim().min(1).optional().describe('Updated Rack name.'),
      rack_type: rackTypeSchema.optional(),
      rack_units: rackHeightSchema.optional().describe('Updated height in units, 1 to 70.'),
      ...rackSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('racks/update.php', {
        client_id: args.client_id,
        rack_id: args.rack_id,
        rack_name: args.rack_name,
        rack_type: args.rack_type,
        rack_units: args.rack_units,
        rack_units_descending: toItflowFlag(args.rack_units_descending),
        rack_model: args.rack_model,
        rack_depth: args.rack_depth,
        rack_power_capacity: args.rack_power_capacity,
        rack_location_id: args.rack_location_id,
        rack_physical_location: args.rack_physical_location,
        rack_description: args.rack_description,
        rack_notes: args.rack_notes,
      }),
  }),

  defineTool({
    name: 'itflow_archive_rack',
    title: 'Archive Rack',
    description:
      'Archive an active ITFlow Rack (reversible via itflow_unarchive_rack). What is mounted in it stays as it is. An already archived Rack returns an error and stays archived.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      rack_id: z.number().int().min(1).describe('ID of the Rack to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('racks/archive.php', { client_id: args.client_id, rack_id: args.rack_id }),
  }),

  defineTool({
    name: 'itflow_unarchive_rack',
    title: 'Unarchive Rack',
    description:
      'Restore an archived ITFlow Rack. A Rack that is not archived returns an error and stays active.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      rack_id: z.number().int().min(1).describe('ID of the Rack to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('racks/unarchive.php', { client_id: args.client_id, rack_id: args.rack_id }),
  }),

  defineTool({
    name: 'itflow_delete_rack',
    title: 'Delete Rack',
    description:
      'Permanently delete an archived ITFlow Rack along with all its rack units and photos; the Assets mounted in it stay. Irreversible; ITFlow requires the Rack to be archived first (itflow_archive_rack).',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      rack_id: z.number().int().min(1).describe('ID of the archived Rack to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('racks/delete.php', { client_id: args.client_id, rack_id: args.rack_id }),
  }),

  defineTool({
    name: 'itflow_create_rack_unit',
    title: 'Create Rack Unit',
    description:
      'Mount an item in an ITFlow Rack: an Asset (asset_id, in one Rack at a time) or a named item (unit_device). Give unit_start_number for a place in the Rack, which must fit and be free on that face, or unit_parent_id to put it in a holder. See what is mounted with itflow_get_rack; there is no separate read tool for rack units.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      rack_id: z.number().int().min(1).describe('ID of the Rack to mount the item in (required).'),
      ...rackUnitSharedFields,
    },
    handler: async (args, { client }) => {
      if (!args.asset_id && !args.unit_device?.trim()) {
        throw new Error('Provide asset_id, or unit_device to name an item that is not an Asset.');
      }
      if (!args.unit_parent_id && args.unit_start_number === undefined) {
        throw new Error(
          'Provide unit_start_number, or unit_parent_id to put the item in a holder.',
        );
      }
      return client.create('rack_units/create.php', {
        client_id: args.client_id,
        rack_id: args.rack_id,
        asset_id: args.asset_id,
        unit_device: args.unit_device,
        unit_type: args.unit_type,
        unit_start_number: args.unit_start_number,
        unit_height: args.unit_height,
        unit_face: args.unit_face,
        unit_full_depth: toItflowFlag(args.unit_full_depth),
        unit_slots: args.unit_slots,
        unit_parent_id: args.unit_parent_id,
        unit_position: args.unit_position,
        unit_power_watts: args.unit_power_watts,
        unit_notes: args.unit_notes,
      });
    },
  }),

  defineTool({
    name: 'itflow_update_rack_unit',
    title: 'Update Rack Unit',
    description:
      'Move or change an item within its ITFlow Rack. Omitted fields keep their current values, and the same placement rules as itflow_create_rack_unit apply. Moving a holder moves the items in it too; it cannot stop being a holder (unit_slots 0) while it holds any. To take an item out of its holder, send unit_parent_id 0 together with a free place in the Rack (unit_start_number): the item still has the units, face and depth of its holder, so unit_parent_id 0 alone is refused as a conflict with that holder. Also send unit_height, unit_face and unit_full_depth where they should differ from the holder. An item cannot be moved to another Rack. Find unit_id with itflow_get_rack; there is no separate read tool for rack units.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      unit_id: z.number().int().min(1).describe('ID of the rack unit to update.'),
      ...rackUnitSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('rack_units/update.php', {
        client_id: args.client_id,
        unit_id: args.unit_id,
        asset_id: args.asset_id,
        unit_device: args.unit_device,
        unit_type: args.unit_type,
        unit_start_number: args.unit_start_number,
        unit_height: args.unit_height,
        unit_face: args.unit_face,
        unit_full_depth: toItflowFlag(args.unit_full_depth),
        unit_slots: args.unit_slots,
        unit_parent_id: args.unit_parent_id,
        unit_position: args.unit_position,
        unit_power_watts: args.unit_power_watts,
        unit_notes: args.unit_notes,
      }),
  }),

  defineTool({
    name: 'itflow_delete_rack_unit',
    title: 'Delete Rack Unit',
    description:
      'Permanently take an item out of its ITFlow Rack; a mounted Asset itself stays. Deleting a holder also removes every item in it, though count reports only the holder. Irreversible, and there is no archive step. Check with itflow_get_rack first; there is no separate read tool for rack units.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      client_id: optionalWriteClientIdSchema,
      unit_id: z.number().int().min(1).describe('ID of the rack unit to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('rack_units/delete.php', {
        client_id: args.client_id,
        unit_id: args.unit_id,
      }),
  }),
];
