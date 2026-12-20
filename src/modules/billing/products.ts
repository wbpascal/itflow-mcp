import { z } from 'zod';
import {
  defineTool,
  paginationSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

const productSharedFields = {
  product_type: z
    .string()
    .optional()
    .describe('Product type (e.g. "service", "product"; defaults to service on create).'),
  product_category_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Income category ID (0 for none).'),
  product_price: z.number().optional().describe('Unit sale price.'),
  product_cost: z.number().optional().describe('Unit purchase cost.'),
  product_tax_id: z.number().int().min(0).optional().describe('Default Tax ID (0 for none).'),
  product_frequency: z
    .string()
    .optional()
    .describe('Optional billing frequency for recurring services.'),
  product_seat_source: z
    .string()
    .optional()
    .describe('Optional default dynamic seat source.'),
  product_code: z.string().optional().describe('Product SKU / code.'),
  product_vendor_id: z.number().int().min(0).optional().describe('Preferred Vendor ID.'),
  product_vendor_part: z.string().optional().describe('Vendor part number.'),
  product_reorder_level: z.number().int().min(0).optional().describe('Stock reorder level.'),
  product_reorder_qty: z.number().int().min(0).optional().describe('Default reorder quantity.'),
  product_location: z.string().optional().describe('Stock storage location.'),
  product_asset_type: z
    .string()
    .optional()
    .describe('Asset type created when hardware is sold.'),
  product_make: z.string().optional().describe('Hardware manufacturer / make.'),
  product_model: z.string().optional().describe('Hardware model.'),
  product_warranty_months: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Warranty duration in months.'),
  product_description: z.string().optional().describe('Customer-facing description.'),
  product_notes: z.string().optional().describe('Internal Product notes.'),
  product_track_stock: z
    .boolean()
    .optional()
    .describe('Whether to track inventory stock levels for this Product.'),
};

export const productTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_products',
    title: 'List Products',
    description: 'List ITFlow catalog Products and services with limit/offset pagination.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('products/read.php', {
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_product',
    title: 'Get Product',
    description: 'Fetch a single ITFlow catalog Product by product_id.',
    module: 'billing',
    tier: 'read',
    inputSchema: {
      product_id: z.number().int().min(1).describe('ID of the Product to fetch.'),
    },
    handler: async (args, { client }) =>
      client.get('products/read.php', { product_id: args.product_id }, 'Product'),
  }),

  defineTool({
    name: 'itflow_create_product',
    title: 'Create Product',
    description: 'Create a new Product or service in the ITFlow catalog.',
    module: 'billing',
    tier: 'write',
    inputSchema: {
      product_name: z.string().min(1).describe('Name of the Product (required).'),
      ...productSharedFields,
    },
    handler: async (args, { client }) =>
      client.create('products/create.php', {
        product_name: args.product_name,
        product_type: args.product_type,
        product_category_id: args.product_category_id,
        product_price: args.product_price,
        product_cost: args.product_cost,
        product_tax_id: args.product_tax_id,
        product_frequency: args.product_frequency,
        product_seat_source: args.product_seat_source,
        product_code: args.product_code,
        product_vendor_id: args.product_vendor_id,
        product_vendor_part: args.product_vendor_part,
        product_reorder_level: args.product_reorder_level,
        product_reorder_qty: args.product_reorder_qty,
        product_location: args.product_location,
        product_asset_type: args.product_asset_type,
        product_make: args.product_make,
        product_model: args.product_model,
        product_warranty_months: args.product_warranty_months,
        product_description: args.product_description,
        product_notes: args.product_notes,
        product_track_stock: toItflowFlag(args.product_track_stock),
      }),
  }),

  defineTool({
    name: 'itflow_update_product',
    title: 'Update Product',
    description:
      'Update fields on an existing ITFlow catalog Product. Omitted fields keep their current values.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      product_id: z.number().int().min(1).describe('ID of the Product to update.'),
      product_name: z.string().min(1).optional().describe('Updated Product name.'),
      ...productSharedFields,
    },
    handler: async (args, { client }) =>
      client.mutate('products/update.php', {
        product_id: args.product_id,
        product_name: args.product_name,
        product_type: args.product_type,
        product_category_id: args.product_category_id,
        product_price: args.product_price,
        product_cost: args.product_cost,
        product_tax_id: args.product_tax_id,
        product_frequency: args.product_frequency,
        product_seat_source: args.product_seat_source,
        product_code: args.product_code,
        product_vendor_id: args.product_vendor_id,
        product_vendor_part: args.product_vendor_part,
        product_reorder_level: args.product_reorder_level,
        product_reorder_qty: args.product_reorder_qty,
        product_location: args.product_location,
        product_asset_type: args.product_asset_type,
        product_make: args.product_make,
        product_model: args.product_model,
        product_warranty_months: args.product_warranty_months,
        product_description: args.product_description,
        product_notes: args.product_notes,
        product_track_stock: toItflowFlag(args.product_track_stock),
      }),
  }),

  defineTool({
    name: 'itflow_archive_product',
    title: 'Archive Product',
    description: 'Archive an active ITFlow Product (reversible via itflow_unarchive_product).',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      product_id: z.number().int().min(1).describe('ID of the Product to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('products/archive.php', {
        product_id: args.product_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_product',
    title: 'Unarchive Product',
    description: 'Restore an archived ITFlow Product.',
    module: 'billing',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      product_id: z.number().int().min(1).describe('ID of the Product to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('products/unarchive.php', {
        product_id: args.product_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_product',
    title: 'Delete Product',
    description:
      'Permanently delete an archived ITFlow Product. Irreversible; ITFlow requires the Product to be archived first.',
    module: 'billing',
    tier: 'destructive',
    inputSchema: {
      product_id: z.number().int().min(1).describe('ID of the archived Product to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('products/delete.php', {
        product_id: args.product_id,
      }),
  }),
];
