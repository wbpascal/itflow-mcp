import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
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

export interface ServerOptions {
  /** Value of ITFLOW_MODULES; undefined for the default profile. */
  modules: string | undefined;
  safety?: Partial<SafetyPolicy>;
  itflow: MockItflow;
}

function createServerOnMock(options: ServerOptions) {
  const config = evalConfig(options.modules, options.safety);
  return createItflowServer({
    config,
    client: new ItflowClient({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      fetchImpl: options.itflow.fetchImpl,
    }),
  }).server;
}

export async function openSession(options: ServerOptions): Promise<Session> {
  const server = createServerOnMock(options);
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

/** Serves the MCP server to another process on this machine, until it is closed. */
export async function serveHttp(
  options: ServerOptions,
): Promise<{ url: string; close(): Promise<void> }> {
  const http = createServer(async (request, response) => {
    if (request.method !== 'POST') {
      response.writeHead(405).end();
      return;
    }
    // Without sessions, each request gets a server of its own. All state is in the mock.
    const server = createServerOnMock(options);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    response.on('close', () => void server.close());
    try {
      await server.connect(transport);
      await transport.handleRequest(request, response);
    } catch (error) {
      console.error(error);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject).listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`,
    close: () =>
      new Promise((resolve) => {
        http.close(() => resolve());
        http.closeAllConnections();
      }),
  };
}
