import { z } from 'zod';
import { ItflowClient } from '../../src/client.js';
import type { ToolDefinition } from '../../src/tooling.js';
import { createMockFetch } from './mock-fetch.js';

type Responder = Parameters<typeof createMockFetch>[0];

/** Calls tools the way the server does: input is validated and stripped by the schema first. */
export function createHarness(
  tools: readonly ToolDefinition[],
  responder: Responder = () => ({ body: { success: 'True', count: 1 } }),
  fileReadExtensions: readonly string[] = [],
) {
  const { fetchImpl, requests } = createMockFetch(responder);
  const client = new ItflowClient({ baseUrl: 'https://itflow.example.com', apiKey: 'k', fetchImpl });
  const find = (name: string) => {
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error(`Missing tool ${name}`);
    return tool;
  };
  return {
    client,
    requests,
    /** Path under api/v1, method, and body or query of every request so far. */
    sent: () =>
      requests.map((r) => [
        r.method,
        r.parsedUrl.pathname.replace('/api/v1/', ''),
        r.method === 'POST' ? r.body : Object.fromEntries(r.parsedUrl.searchParams),
      ]),
    call: async (name: string, args: Record<string, unknown>) =>
      find(name).handler(z.object(find(name).inputSchema).parse(args), {
        client,
        safety: { readOnly: false, allowExternalActions: true, allowDestructive: true },
        fileReadExtensions,
      }),
    accepts: (name: string, args: Record<string, unknown>) =>
      z.object(find(name).inputSchema).safeParse(args).success,
  };
}

export function tiersOf(tools: readonly ToolDefinition[]) {
  return Object.fromEntries(tools.map((t) => [t.name, t.tier]));
}

export const created = (extra: Record<string, unknown> = {}) => ({
  body: { ...extra, success: 'True', count: '1', data: [{ insert_id: 7 }] },
});

export const found = (...data: Array<Record<string, unknown>>) => ({
  body: { success: 'True', count: data.length, data },
});

export const noResource = {
  body: {
    success: 'False',
    message: 'No resource (for this client and company) with the specified parameter(s).',
  },
};
