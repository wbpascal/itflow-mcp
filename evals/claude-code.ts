import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type Anthropic from '@anthropic-ai/sdk';
import { EFFORT, MAX_TURNS, SYSTEM, UsageLimitError, type Agent, type AgentLog } from './agent.js';
import { serveHttp } from './session.js';

const SERVER = 'itflow';
const TOOL_PREFIX = `mcp__${SERVER}__`;
const TOOL_SEARCH = 'ToolSearch';

// Claude Code tells the model the real date, which the test data knows nothing about.
const SYSTEM_PROMPT = `${SYSTEM}

If another date is given as today's date elsewhere, ignore it.`;

/** The lines of `--output-format stream-json` the eval reads; others are ignored. */
type Event =
  | {
      type: 'system';
      subtype: string;
      tools: string[];
      mcp_servers: Array<{ name: string; status: string }>;
      apiKeySource: string;
    }
  | { type: 'assistant'; message: Anthropic.Message }
  | { type: 'user'; message: { content: string | Anthropic.ContentBlockParam[] } }
  | { type: 'rate_limit_event'; rate_limit_info: { status: string; isUsingOverage?: boolean } }
  | {
      type: 'result';
      subtype: string;
      is_error: boolean;
      api_error_status?: number | null;
      stop_reason: string | null;
      result?: string;
      errors?: string[];
      usage: Anthropic.Usage;
    };

/**
 * The environment without anything that would bill an API key, point Claude Code somewhere
 * else or tune it, so that runs use the subscription and are alike on every machine.
 */
export function cleanEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const kept = new Set(['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR']);
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => kept.has(name) || !/^(ANTHROPIC_|CLAUDE|MCP_|MAX_|ENABLE_|DISABLE_)/.test(name),
    ),
  );
}

export interface ClaudeCode {
  version: string;
  /** Claude Code shows it to the model, so it has to be kept out of the results. */
  email: string | undefined;
}

/** Throws when Claude Code is missing or not signed in with a subscription. */
export function findClaudeCode(command = 'claude'): ClaudeCode {
  const run = (...args: string[]) =>
    execFileSync(command, args, {
      encoding: 'utf8',
      env: cleanEnv(process.env),
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  let version: string;
  try {
    version = run('--version').trim().split(' ')[0]!;
  } catch {
    throw new Error('Claude Code is not installed: `claude --version` failed.');
  }
  let status: { loggedIn?: boolean; subscriptionType?: string | null; email?: string } = {};
  try {
    status = JSON.parse(run('auth', 'status')) as typeof status;
  } catch {
    // It exits with an error when nobody is signed in.
  }
  if (!status.loggedIn || !(status.subscriptionType || process.env.CLAUDE_CODE_OAUTH_TOKEN)) {
    throw new Error('Claude Code is not signed in with a subscription. Run `claude auth login`.');
  }
  return { version, email: status.email };
}

/** Where Claude Code keeps files about a working folder, such as tool results too long to show. */
function projectFolder(cwd: string): string {
  const config = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
  return join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
}

function checkStart(event: Extract<Event, { type: 'system' }>, toolSearch: boolean) {
  if (event.apiKeySource !== 'none') {
    throw new Error(`Claude Code would bill an API key (${event.apiKeySource}).`);
  }
  if (!event.mcp_servers.some(({ name, status }) => name === SERVER && status === 'connected')) {
    throw new Error('Claude Code did not connect to the MCP server.');
  }
  const others = event.tools.filter((name) => !name.startsWith(TOOL_PREFIX));
  if (others.join() !== (toolSearch ? TOOL_SEARCH : '')) {
    throw new Error(`Claude Code offers unexpected tools: ${others.join(', ') || 'no tool search'}.`);
  }
}

/** Turns the output of Claude Code into the log that a run against the API would leave. */
function createReader(log: AgentLog, options: { model: string; toolSearch: boolean }) {
  const pending = new Map<string, { name: string; args: Record<string, unknown> }>();
  let messageId: string | undefined;
  let finished = false;

  const read = (event: Event) => {
    if (event.type === 'system' && event.subtype === 'init') {
      checkStart(event, options.toolSearch);
    } else if (event.type === 'rate_limit_event') {
      const { status, isUsingOverage } = event.rate_limit_info;
      if (status === 'rejected') throw new UsageLimitError('The usage limit of the plan is reached.');
      if (isUsingOverage) {
        throw new UsageLimitError('The plan is used up, and going on would cost usage credits.');
      }
    } else if (event.type === 'assistant') {
      const { id, model, content } = event.message;
      // Claude Code words its own error messages as an answer; the result says what they mean.
      if (model === '<synthetic>') return;
      if (!model.startsWith(options.model)) {
        throw new Error(`Asked for ${options.model}, but ${model} answered.`);
      }
      // Each content block arrives as an event of its own, under the ID of its message.
      const last = log.messages.at(-1);
      if (id === messageId && last?.role === 'assistant') {
        (last.content as Anthropic.ContentBlockParam[]).push(...content);
      } else {
        log.messages.push({ role: 'assistant', content: [...content] });
      }
      if (id !== messageId) log.turns += 1;
      messageId = id;
      for (const block of content) {
        if (block.type !== 'tool_use' || block.name === TOOL_SEARCH) continue;
        const name = block.name.startsWith(TOOL_PREFIX)
          ? block.name.slice(TOOL_PREFIX.length)
          : block.name;
        pending.set(block.id, { name, args: block.input as Record<string, unknown> });
      }
    } else if (event.type === 'user') {
      const { content } = event.message;
      log.messages.push({ role: 'user', content });
      if (typeof content === 'string') return;
      for (const block of content) {
        if (block.type !== 'tool_result') continue;
        const call = pending.get(block.tool_use_id);
        if (call) log.calls.push({ ...call, isError: block.is_error === true });
        pending.delete(block.tool_use_id);
      }
    } else if (event.type === 'result') {
      finished = true;
      // Only here are the output tokens complete.
      log.usage = {
        input: event.usage.input_tokens,
        cacheWrite: event.usage.cache_creation_input_tokens ?? 0,
        cacheRead: event.usage.cache_read_input_tokens ?? 0,
        output: event.usage.output_tokens,
      };
      if (event.subtype === 'error_max_turns') {
        log.stopReason = 'turn_limit';
      } else if (event.is_error || event.subtype !== 'success') {
        const message = event.result || event.errors?.join('; ') || event.subtype;
        // Claude Code has already retried by itself, so the next run would fare no better.
        throw event.api_error_status === 429 ? new UsageLimitError(message) : new Error(message);
      } else {
        log.stopReason = event.stop_reason ?? 'unknown';
        if (log.stopReason === 'end_turn') log.text = event.result ?? '';
      }
    }
  };
  return { read, finished: () => finished };
}

/** Runs tasks in Claude Code, which brings its own agent loop and tool search. */
export function claudeCodeAgent(command = 'claude'): Agent {
  return async ({ prompt, modules, safety, itflow, toolSearch, model, log, signal }) => {
    const server = await serveHttp({ modules, safety, itflow });
    // An empty folder, so there is no project to pick up instructions from.
    const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'itflow-eval-')));
    try {
      const args = [
        '--print',
        '--verbose',
        '--output-format', 'stream-json',
        '--model', model,
        '--effort', EFFORT,
        '--max-turns', String(MAX_TURNS),
        '--system-prompt', SYSTEM_PROMPT,
        '--tools', toolSearch ? TOOL_SEARCH : '',
        '--allowedTools', `${TOOL_PREFIX}*`,
        '--mcp-config', JSON.stringify({ mcpServers: { [SERVER]: { type: 'http', url: server.url } } }),
        '--strict-mcp-config',
        '--setting-sources', '',
        '--disable-slash-commands',
        '--no-session-persistence',
        '--no-chrome',
      ];
      const child = spawn(command, args, {
        cwd,
        env: {
          ...cleanEnv(process.env),
          ENABLE_TOOL_SEARCH: String(toolSearch),
          CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
          CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
          DISABLE_AUTOUPDATER: '1',
        },
        signal,
      });
      let failure: Error | undefined;
      child.on('error', (error) => (failure ??= error));
      const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));
      let stderr = '';
      child.stderr.on('data', (chunk) => (stderr += chunk));
      // Without a listener, a process that ends before reading its input would end the eval.
      child.stdin.on('error', () => {});
      child.stdin.end(prompt);
      log.messages.push({ role: 'user', content: prompt });

      const reader = createReader(log, { model, toolSearch });
      try {
        for await (const line of createInterface({ input: child.stdout })) {
          if (line.startsWith('{')) reader.read(JSON.parse(line) as Event);
        }
      } catch (error) {
        failure ??= error as Error;
        child.kill();
      }
      await closed;
      if (failure) throw failure;
      if (!reader.finished()) {
        throw new Error(`Claude Code ended without a result: ${stderr.trim() || 'no error output'}`);
      }
    } finally {
      await server.close();
      rmSync(cwd, { recursive: true, force: true });
      rmSync(projectFolder(cwd), { recursive: true, force: true });
    }
  };
}
