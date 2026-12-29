import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { ItflowClient } from '../src/client.js';
import { parseConfig, type SafetyPolicy } from '../src/config.js';
import { createItflowServer } from '../src/server.js';
import type { MockItflow } from './mock-itflow.js';

export interface ToolResult {
  text: string;
  isError: boolean;
}

/** The real MCP server, connected in memory, with the mock where the Instance would be. */
export interface Session {
  tools: Tool[];
  instructions: string | undefined;
  call(name: string, args: Record<string, unknown>): Promise<ToolResult>;
  close(): Promise<void>;
}

/**
 * Throws a ConfigError when this version of the server does not know the Modules.
 * Settings are passed in full, so ITFLOW_* variables of the shell have no influence.
 */
export function evalConfig(modules: string | undefined, safety: Partial<SafetyPolicy> = {}) {
  const parsed = parseConfig({
    ITFLOW_URL: 'https://itflow.example.com',
    ITFLOW_API_KEY: 'mock',
    ITFLOW_MODULES: modules,
    ITFLOW_ALLOW_EXTERNAL_ACTIONS: String(safety.allowExternalActions ?? false),
    ITFLOW_ALLOW_DESTRUCTIVE: String(safety.allowDestructive ?? false),
  });
  if (parsed.kind !== 'config') throw new Error('Unreachable: no CLI flags were passed.');
  return parsed.config;
}

export async function openSession(options: {
  modules: string | undefined;
  safety?: Partial<SafetyPolicy>;
  itflow: MockItflow;
}): Promise<Session> {
  const config = evalConfig(options.modules, options.safety);
  const { server } = createItflowServer({
    config,
    client: new ItflowClient({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      fetchImpl: options.itflow.fetchImpl,
    }),
  });
  const mcp = new Client({ name: 'itflow-mcp-eval', version: '1' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), mcp.connect(clientTransport)]);

  const { tools } = await mcp.listTools();
  return {
    tools,
    instructions: mcp.getInstructions(),
    async call(name, args) {
      const result = await mcp.callTool({ name, arguments: args });
      const content = result.content as Array<{ type: string; text?: string }>;
      return {
        text: content.map((block) => block.text ?? '').join('\n'),
        isError: result.isError === true,
      };
    },
    async close() {
      await mcp.close();
      await server.close();
    },
  };
}
