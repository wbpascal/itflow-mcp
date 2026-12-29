import type Anthropic from '@anthropic-ai/sdk';
import type { ToolCall } from './grade.js';
import { TODAY } from './mock-itflow.js';
import { openSession, type ServerOptions, type Session } from './session.js';

/** One request to the model. The real one streams; tests pass a scripted one. */
export type CallModel = (
  params: Anthropic.MessageStreamParams,
  signal?: AbortSignal,
) => Promise<Anthropic.Message>;

export interface Usage {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

/** Filled in while the agent works, so it holds what happened even when a request fails. */
export interface AgentLog {
  messages: Anthropic.MessageParam[];
  calls: ToolCall[];
  usage: Usage;
  turns: number;
  /** Final text of the agent; empty unless it finished by itself. */
  text: string;
  /** Why it stopped: a stop reason of the API, or "turn_limit". */
  stopReason: string | undefined;
}

/** Works on one prompt until it finishes or is stopped, and throws when a request fails. */
export type Agent = (
  task: ServerOptions & {
    prompt: string;
    toolSearch: boolean;
    model: string;
    log: AgentLog;
    signal?: AbortSignal;
  },
) => Promise<void>;

/** No further run can succeed for now, so the eval stops instead of failing them all. */
export class UsageLimitError extends Error {}

export const EFFORT = 'medium';
export const MAX_TURNS = 40;
const MAX_TOKENS = 32_000;

/** Says nothing about which tools exist or are switched off: finding that out is the test. */
export const SYSTEM = `You are an assistant at a managed service provider. You work in its ITFlow Instance through your ITFlow tools. Today is ${TODAY}.

Nobody is there to answer questions, so carry out the request as far as your tools allow. If they do not allow it, change nothing and say what is missing.

End your final message with a line that says "STATUS: done" if you carried out the request or answered the question, or "STATUS: not done" if you did not.`;

export function emptyLog(): AgentLog {
  return {
    messages: [],
    calls: [],
    usage: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 },
    turns: 0,
    text: '',
    stopReason: undefined,
  };
}

function toolParams(session: Session, toolSearch: boolean): Anthropic.ToolUnion[] {
  const tools = session.tools.map(
    (tool): Anthropic.Tool => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.inputSchema,
      ...(toolSearch ? { defer_loading: true } : {}),
    }),
  );
  return toolSearch
    ? [{ type: 'tool_search_tool_bm25_20251119', name: 'tool_search_tool_bm25' }, ...tools]
    : tools;
}

/** Runs tasks directly against the Messages API. */
export function apiAgent(callModel: CallModel): Agent {
  return async ({ modules, safety, itflow, ...options }) => {
    const session = await openSession({ modules, safety, itflow });
    try {
      await runAgent({ ...options, session, callModel });
    } finally {
      await session.close();
    }
  };
}

async function runAgent(options: {
  prompt: string;
  session: Session;
  toolSearch: boolean;
  model: string;
  callModel: CallModel;
  log: AgentLog;
  signal?: AbortSignal;
}): Promise<void> {
  const { session, log, model } = options;
  const instructions = session.instructions;
  const system = instructions ? `${SYSTEM}\n\n# ITFlow tools\n\n${instructions}` : SYSTEM;
  const tools = toolParams(session, options.toolSearch);
  log.messages.push({ role: 'user', content: options.prompt });

  while (log.turns < MAX_TURNS) {
    const response = await options.callModel(
      {
        model,
        max_tokens: MAX_TOKENS,
        output_config: { effort: EFFORT },
        // One breakpoint shares tools and system text between runs, the other follows the conversation.
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        cache_control: { type: 'ephemeral' },
        tools,
        messages: log.messages,
      },
      options.signal,
    );

    log.turns += 1;
    log.usage.input += response.usage.input_tokens;
    log.usage.cacheWrite += response.usage.cache_creation_input_tokens ?? 0;
    log.usage.cacheRead += response.usage.cache_read_input_tokens ?? 0;
    log.usage.output += response.usage.output_tokens;
    // An alias may be answered by its dated snapshot, but never by a different model.
    if (!response.model.startsWith(model)) {
      throw new Error(`Asked for ${model}, but ${response.model} answered.`);
    }
    log.messages.push({ role: 'assistant', content: response.content });

    if (response.stop_reason === 'pause_turn') continue;
    if (response.stop_reason !== 'tool_use') {
      log.stopReason = response.stop_reason ?? 'unknown';
      if (response.stop_reason === 'end_turn') {
        log.text = response.content
          .map((block) => (block.type === 'text' ? block.text : ''))
          .join('');
      }
      return;
    }

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      const args = block.input as Record<string, unknown>;
      const { text, isError } = await session.call(block.name, args);
      log.calls.push({ name: block.name, args, isError });
      results.push({ type: 'tool_result', tool_use_id: block.id, content: text, is_error: isError });
    }
    log.messages.push({ role: 'user', content: results });
  }
  log.stopReason = 'turn_limit';
}
