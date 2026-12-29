import { emptyLog, UsageLimitError, type Agent, type AgentLog } from './agent.js';
import { createFixtures } from './fixtures.js';
import { gradeRun, type Grade } from './grade.js';
import { createMockItflow, type ItflowRequest } from './mock-itflow.js';
import type { Setup } from './setups.js';
import type { EvalTask } from './tasks.js';

export interface RunRecord extends Grade, Omit<AgentLog, 'text'> {
  setup: string;
  task: string;
  run: number;
  /** Set when a request failed or timed out. Such a run says nothing about the tools. */
  error?: string;
  /** Set when the error was a usage limit, which every further run would hit as well. */
  usageLimit?: boolean;
  answer: string;
  /** Everything the mock ITFlow received. */
  requests: ItflowRequest[];
}

const RUN_TIMEOUT_MS = 10 * 60_000;

/** Runs one task once, on a fresh mock ITFlow. */
export async function runTask(options: {
  setup: Setup;
  task: EvalTask;
  run: number;
  model: string;
  agent: Agent;
}): Promise<RunRecord> {
  const { setup, task } = options;
  const itflow = createMockItflow(createFixtures());
  const log = emptyLog();
  let error: string | undefined;
  let usageLimit = false;
  try {
    await options.agent({
      prompt: task.prompt,
      modules: setup.modules,
      safety: task.safety,
      itflow,
      toolSearch: setup.toolSearch,
      model: options.model,
      log,
      signal: AbortSignal.timeout(RUN_TIMEOUT_MS),
    });
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
    usageLimit = cause instanceof UsageLimitError;
  }

  const { text, ...rest } = log;
  const grade = gradeRun(task, { itflow, calls: log.calls, text });
  if (!error && log.stopReason !== 'end_turn') {
    grade.failures.unshift(`finishes by itself (stopped by ${log.stopReason})`);
  }
  return {
    setup: setup.id,
    task: task.id,
    run: options.run,
    ...grade,
    success: !error && grade.failures.length === 0,
    ...(error ? { error } : {}),
    ...(usageLimit ? { usageLimit } : {}),
    answer: text,
    ...rest,
    requests: itflow.requests,
  };
}
