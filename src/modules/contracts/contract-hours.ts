import { z } from 'zod';
import {
  defineTool,
  isoDateSchema,
  optionalWriteClientIdSchema,
  requiredIsoDateSchema,
  toItflowFlag,
  type ToolDefinition,
} from '../../tooling.js';

export const contractHourTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_add_contract_hours_block',
    title: 'Add Contract Prepaid Hours Block',
    description:
      'Add a block of prepaid support hours to a Draft, Active, or still-in-force Contract, optionally generating a Draft Invoice for them.',
    module: 'contracts',
    tier: 'write',
    inputSchema: {
      contract_id: z.number().int().min(1).describe('ID of the Contract to add hours to.'),
      client_id: optionalWriteClientIdSchema,
      hours: z.number().positive().describe('Number of prepaid hours in the block (> 0).'),
      bought: requiredIsoDateSchema.describe('Purchase date of the hours block (YYYY-MM-DD).'),
      expires: isoDateSchema.describe('Optional expiry date (YYYY-MM-DD; omit for never expires).'),
      price: z
        .number()
        .min(0)
        .optional()
        .describe('Price of the hours block (required when invoice is true).'),
      note: z.string().optional().describe('Optional note for the hours block.'),
      invoice: z
        .boolean()
        .optional()
        .describe('When true, creates a Draft Invoice for the hours block (requires price).'),
      category: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('Optional income category ID for the generated Draft Invoice.'),
    },
    handler: async (args, { client }) =>
      client.create('contract_hours/create.php', {
        contract_id: args.contract_id,
        client_id: args.client_id,
        hours: args.hours,
        bought: args.bought,
        expires: args.expires,
        price: args.price,
        note: args.note,
        invoice: toItflowFlag(args.invoice),
        category: args.category,
      }),
  }),

  defineTool({
    name: 'itflow_delete_contract_hours_block',
    title: 'Delete Contract Prepaid Hours Block',
    description:
      'Permanently delete a prepaid hours block from a Contract (blocked if any Ticket time was drawn from it; any Invoice created for it stays).',
    module: 'contracts',
    tier: 'destructive',
    inputSchema: {
      contract_block_id: z
        .number()
        .int()
        .min(1)
        .describe('ID of the prepaid hours block to permanently delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contract_hours/delete.php', {
        contract_block_id: args.contract_block_id,
        client_id: args.client_id,
      }),
  }),
];
