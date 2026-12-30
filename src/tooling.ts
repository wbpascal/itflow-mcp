import { z } from 'zod';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ItflowConfig, ModuleName, SafetyPolicy } from './config.js';
import { ItflowApiError, type ItflowClient, type ListResult } from './client.js';

export type SafetyTier = 'read' | 'write' | 'external' | 'destructive';

export interface ToolContext {
  client: ItflowClient;
  safety: SafetyPolicy;
  /** File extensions whose content may be read; empty when reading is turned off. */
  fileReadExtensions: readonly string[];
}

export interface ToolDefinition<TShape extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  module: ModuleName;
  tier: SafetyTier;
  idempotent?: boolean;
  /** Leave the tool unregistered when this returns false, on top of the tier check. */
  isAvailable?: (config: ItflowConfig) => boolean;
  inputSchema: TShape;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (args: any, ctx: ToolContext) => Promise<Record<string, unknown>>;
}

export interface TypedToolDefinition<TShape extends z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  module: ModuleName;
  tier: SafetyTier;
  idempotent?: boolean;
  isAvailable?: (config: ItflowConfig) => boolean;
  inputSchema: TShape;
  handler: (
    args: z.infer<z.ZodObject<TShape>>,
    ctx: ToolContext,
  ) => Promise<Record<string, unknown>>;
}

export function defineTool<TShape extends z.ZodRawShape>(
  def: TypedToolDefinition<TShape>,
): ToolDefinition {
  return def;
}

export function isTierEnabled(tier: SafetyTier, safety: SafetyPolicy): boolean {
  if (tier === 'read') {
    return true;
  }
  if (safety.readOnly) {
    return false;
  }
  if (tier === 'write') {
    return true;
  }
  if (tier === 'external') {
    return safety.allowExternalActions;
  }
  if (tier === 'destructive') {
    return safety.allowDestructive;
  }
  return false;
}

export function annotationsForTier(
  tier: SafetyTier,
  idempotentOverride?: boolean,
): ToolAnnotations {
  switch (tier) {
    case 'read':
      return {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: idempotentOverride ?? true,
        openWorldHint: false,
      };
    case 'write':
      return {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: idempotentOverride ?? false,
        openWorldHint: false,
      };
    case 'external':
      return {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: idempotentOverride ?? false,
        openWorldHint: true,
      };
    case 'destructive':
      return {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: idempotentOverride ?? true,
        openWorldHint: false,
      };
  }
}

export function formatToolSuccess(data: Record<string, unknown>) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
    structuredContent: data,
  };
}

export function formatToolError(error: unknown) {
  let message: string;
  if (error instanceof ItflowApiError) {
    message = error.message;
  } else if (error instanceof Error) {
    message = error.message;
  } else {
    message = String(error);
  }

  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: message,
      },
    ],
  };
}

/**
 * Leaves large fields out of a list and names them in `omitted_fields` (ADR-0003), so an
 * assistant knows to fetch the record with the matching get tool.
 */
export function omitFields(
  result: ListResult,
  fields: readonly string[],
): Record<string, unknown> {
  const { items, ...envelope } = result;
  return {
    ...envelope,
    omitted_fields: [...fields],
    items: items.map((item) =>
      Object.fromEntries(Object.entries(item).filter(([name]) => !fields.includes(name))),
    ),
  };
}

export const paginationSchema = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe('Maximum number of records to return (default 50).'),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Number of records to skip for pagination (default 0).'),
};

export const optionalClientIdSchema = z
  .number()
  .int()
  .min(0)
  .optional()
  .describe(
    'Optional Client ID to narrow results (0 for internal/global records where supported).',
  );

export const writeClientIdSchema = z
  .number()
  .int()
  .min(1)
  .describe('Client ID that owns the target record.');

export const optionalWriteClientIdSchema = z
  .number()
  .int()
  .min(0)
  .optional()
  .describe(
    'Client ID that owns the target record (0 or omitted for internal records where supported; required for Client-restricted API Keys).',
  );

export function toItflowFlag(value: boolean | undefined): 0 | 1 | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value ? 1 : 0;
}

export const requiredIsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');

export const isoDateSchema = requiredIsoDateSchema.optional();

export const isoDateOrEmptySchema = z
  .string()
  .regex(/^$|^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date or empty string')
  .optional();
