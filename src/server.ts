import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ItflowConfig } from './config.js';
import { ItflowClient } from './client.js';
import { buildInstructions } from './instructions.js';
import {
  annotationsForTier,
  formatToolError,
  formatToolSuccess,
  isTierEnabled,
  type ToolDefinition,
} from './tooling.js';
import { getToolsForModules } from './modules/index.js';

export const SERVER_NAME = '@wpascal/itflow-mcp';
export const SERVER_VERSION = '0.2.0';

export interface CreateServerOptions {
  config: ItflowConfig;
  client?: ItflowClient;
  tools?: readonly ToolDefinition[];
}

export interface CreatedServer {
  server: McpServer;
  client: ItflowClient;
  registeredTools: readonly ToolDefinition[];
}

export function createItflowServer(options: CreateServerOptions): CreatedServer {
  const { config } = options;
  const client =
    options.client ??
    new ItflowClient({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      timeoutMs: config.timeoutMs,
      userAgent: `itflow-mcp/${SERVER_VERSION}`,
    });

  const candidateTools = options.tools ?? getToolsForModules(config.modules, config.corePreset);
  const registeredTools = candidateTools.filter(
    (tool) => isTierEnabled(tool.tier, config.safety) && tool.isAvailable?.(config) !== false,
  );

  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: buildInstructions(config, registeredTools) },
  );

  for (const tool of registeredTools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: annotationsForTier(tool.tier, tool.idempotent),
      },
      async (args) => {
        try {
          const result = await tool.handler(args, {
            client,
            safety: config.safety,
            fileReadExtensions: config.fileReadExtensions,
          });
          return formatToolSuccess(result);
        } catch (error) {
          return formatToolError(error);
        }
      },
    );
  }

  return { server, client, registeredTools };
}
