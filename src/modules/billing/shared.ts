import { z } from 'zod';

export const billingTaxIdSchema = z
  .union([z.number().int().min(0), z.literal('default')])
  .optional()
  .describe('Tax ID (0 for no tax, or "default" for the Client default tax rate).');

export const billingFrequencySchema = z
  .enum(['month', 'quarter', 'year'])
  .optional()
  .describe('Billing frequency: month, quarter, or year.');

export const billingLineItemCreateSchema = z.object({
  product_id: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Optional Product ID to populate default name, description, and price.'),
  name: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe('Line item name (required unless product_id supplies it).'),
  description: z.string().optional().describe('Line item description.'),
  qty: z
    .number()
    .positive()
    .optional()
    .describe('Line quantity (must be > 0; defaults to 1).'),
  price: z
    .number()
    .optional()
    .describe('Unit price (required unless product_id supplies it).'),
  tax_id: billingTaxIdSchema,
});

export const quoteLineItemCreateSchema = billingLineItemCreateSchema.extend({
  frequency: billingFrequencySchema.describe(
    'Optional recurring billing cadence for this Quote line (omit for one-time; month, quarter, or year).',
  ),
});

export const sentMethodSchema = z
  .string()
  .min(1)
  .max(200)
  .describe(
    'How the document was sent outside ITFlow (e.g. "Sent by Snail Mail", "Sent by Email Client", "Hand Delivered", "Sent by Fax", "Sent by Courier").',
  );
