import type { ToolDefinition } from '../../src/tooling.js';
import { createHarness, found, noResource } from './module-harness.js';

export type Row = Record<string, unknown>;

interface ListedTable {
  tools: readonly ToolDefinition[];
  /** The list tool under test. */
  tool: string;
  /** Column prefix, such as "ticket_". */
  prefix: string;
}

/** An ITFlow whose read.php lists by ID ascending and filters by Client only. */
export function listHarness(
  { tools, tool, prefix }: ListedTable,
  rows: Row[],
  beforeRequest: (n: number, offset: number) => void = () => {},
) {
  let served = 0;
  const h = createHarness(tools, (req) => {
    const query = req.parsedUrl.searchParams;
    const offset = Number(query.get('offset'));
    beforeRequest(++served, offset);
    const clientId = Number(query.get('client_id') ?? 0);
    const page = rows
      .filter((row) => !clientId || row[`${prefix}client_id`] === clientId)
      .slice(offset, offset + Number(query.get('limit')));
    return page.length === 0 ? noResource : found(...page);
  });
  return {
    ...h,
    list: async (args: Record<string, unknown> = {}) => {
      const result: Record<string, unknown> = await h.call(tool, args);
      return {
        ...result,
        has_more: result.has_more,
        ids: (result.items as Row[]).map((row) => row[`${prefix}id`] as number),
      };
    },
    /** Records asked for, leaving out one-record probes. */
    recordsRead: () =>
      h.requests
        .map((r) => Number(r.parsedUrl.searchParams.get('limit')))
        .filter((limit) => limit > 1)
        .reduce((sum, limit) => sum + limit, 0),
  };
}
