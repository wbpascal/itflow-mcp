import { emptyLog, runAgent, type AgentLog, type CallModel } from './agent.js';
import { createFixtures } from './fixtures.js';
import { gradeRun, type Grade } from './grade.js';
import { createMockItflow, type ItflowRequest } from './mock-itflow.js';
import { openSession } from './session.js';
import type { Setup } from './setups.js';
import type { EvalTask } from './tasks.js';

export interface RunRecord extends Grade, Omit<AgentLog, 'text'> {
  setup: string;
  task: string;
  run: number;
  /** Set when a request failed or timed out. Such a run says nothing about the tools. */
  error?: string;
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
  callModel: CallModel;
}): Promise<RunRecord> {
  const { setup, task } = options;
  const itflow = createMockItflow(createFixtures());
  const session = await openSession({ modules: setup.modules, safety: task.safety, itflow });
  const log = emptyLog();
  let error: string | undefined;
  try {
    await runAgent({
      prompt: task.prompt,
      session,
      toolSearch: setup.toolSearch,
      model: options.model,
      callModel: options.callModel,
      log,
      signal: AbortSignal.timeout(RUN_TIMEOUT_MS),
    });
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  } finally {
    await session.close();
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
    answer: text,
    ...rest,
    requests: itflow.requests,
  };
}
