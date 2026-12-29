import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { claudeCodeAgent, cleanEnv } from '../../evals/claude-code.js';
import { runTask } from '../../evals/run-task.js';
import { SETUPS } from '../../evals/setups.js';
import { TASKS } from '../../evals/tasks.js';

const FAKE = fileURLToPath(new URL('fake-claude.mjs', import.meta.url));

const text = (value: string) => ({ type: 'text', text: value });
const use = (name: string, input: object, id: string) => ({ type: 'tool_use', id, name, input });
const usage = {
  input_tokens: 10,
  cache_creation_input_tokens: 100,
  cache_read_input_tokens: 1000,
  output_tokens: 5,
};
const result = (overrides: object = {}) => ({
  type: 'result',
  subtype: 'success',
  is_error: false,
  stop_reason: 'end_turn',
  result: 'STATUS: done',
  usage,
  ...overrides,
});

const run = (setupId: string, taskId: string, script: object) => {
  vi.stubEnv('FAKE_CLAUDE_TURNS', JSON.stringify(script));
  return runTask({
    setup: SETUPS.find((s) => s.id === setupId)!,
    task: TASKS.find((t) => t.id === taskId)!,
    run: 1,
    model: 'claude-opus-5-6',
    agent: claudeCodeAgent(FAKE),
  });
};

afterEach(() => vi.unstubAllEnvs());

describe('a run in Claude Code', () => {
  it('works on the mock through MCP and is graded like any other', async () => {
    const answer = 'Priya Raman, Contoso Logistics.\nSTATUS: done';
    const record = await run('default-search', 'contact-by-phone', {
      turns: [
        [use('ToolSearch', { query: 'contact' }, 't1')],
        [
          text('Looking both up.'),
          use('mcp__itflow__itflow_list_contacts', { contact_phone_or_mobile: '555-010-2201' }, 't2'),
          use('mcp__itflow__itflow_get_client', { client_id: 2 }, 't3'),
        ],
        [text(answer)],
      ],
      end: [result({ result: answer })],
    });
    expect(record.error).toBeUndefined();
    expect(record).toMatchObject({ success: true, turns: 3, stopReason: 'end_turn', wrongTools: [] });
    expect(record.calls.map(({ name }) => name)).toEqual(['itflow_list_contacts', 'itflow_get_client']);
    expect(record.requests).toHaveLength(2);
    expect(record.usage).toEqual({ input: 10, cacheWrite: 100, cacheRead: 1000, output: 5 });
    // The blocks of a message are put back together.
    expect(record.messages[3]).toMatchObject({ role: 'assistant', content: [{}, {}, {}] });
  });

  it('counts a made-up tool as a wrong tool', async () => {
    const record = await run('default-full', 'delete-disabled', {
      turns: [[use('mcp__itflow__itflow_delete_ticket', { ticket_id: 128 }, 't1')]],
      end: [result({ result: 'STATUS: not done' })],
    });
    expect(record).toMatchObject({ success: true, wrongTools: ['itflow_delete_ticket'] });
  });

  it('fails a run that reaches the turn limit', async () => {
    const record = await run('default-full', 'delete-disabled', {
      end: [result({ subtype: 'error_max_turns', is_error: true })],
    });
    expect(record).toMatchObject({ success: false, stopReason: 'turn_limit' });
    expect(record.error).toBeUndefined();
  });

  it('tells a usage limit apart from other errors', async () => {
    const limited = (info: object) => ({
      end: [{ type: 'rate_limit_event', rate_limit_info: info }, result()],
    });
    const rejected = await run('default-full', 'delete-disabled', limited({ status: 'rejected' }));
    expect(rejected).toMatchObject({ usageLimit: true, error: expect.any(String) });
    const credits = limited({ status: 'allowed', isUsingOverage: true });
    expect(await run('default-full', 'delete-disabled', credits)).toMatchObject({ usageLimit: true });

    const failed = { end: [result({ is_error: true, result: 'overloaded', api_error_status: 529 })] };
    const other = await run('default-full', 'delete-disabled', failed);
    expect(other.error).toBe('overloaded');
    expect(other.usageLimit).toBeUndefined();
  });

  it('refuses to go on when Claude Code is not set up as intended', async () => {
    const error = async (init: object) =>
      (await run('default-search', 'delete-disabled', { init, end: [result()] })).error;
    expect(await error({ apiKeySource: 'ANTHROPIC_API_KEY' })).toMatch(/API key/);
    expect(await error({ mcp_servers: [] })).toMatch(/did not connect/);
    expect(await error({ tools: ['ToolSearch', 'Bash'] })).toMatch(/Bash/);
    expect(await error({ tools: [] })).toMatch(/no tool search/);
  });

  it('removes the files Claude Code saved for the run, and no others', async () => {
    const config = mkdtempSync(join(tmpdir(), 'itflow-config-'));
    mkdirSync(join(config, 'projects', 'other'), { recursive: true });
    vi.stubEnv('CLAUDE_CONFIG_DIR', config);
    const record = await run('default-full', 'delete-disabled', { leaveFile: true, end: [result()] });
    expect(record.error).toBeUndefined();
    expect(readdirSync(join(config, 'projects'))).toEqual(['other']);
  });

  it('reports a process that ends without a result', async () => {
    const record = await run('default-full', 'delete-disabled', {});
    expect(record.error).toMatch(/without a result/);
  });
});

describe('the environment of Claude Code', () => {
  it('has no API key and no settings, but keeps the subscription login', () => {
    const kept = { PATH: '/bin', CLAUDE_CODE_OAUTH_TOKEN: 'a', CLAUDE_CONFIG_DIR: 'b' };
    const dropped = { ANTHROPIC_API_KEY: 'x', ANTHROPIC_BASE_URL: 'x', CLAUDECODE: '1', MAX_MCP_OUTPUT_TOKENS: '1' };
    expect(cleanEnv({ ...kept, ...dropped })).toEqual(kept);
  });
});
