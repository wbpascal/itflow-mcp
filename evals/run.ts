import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import { apiAgent, EFFORT, type Agent } from './agent.js';
import { claudeCodeAgent, findClaudeCode } from './claude-code.js';
import { renderReport, summarize } from './report.js';
import { openResults, readResults, type EvalInfo } from './results.js';
import { runTask, type RunRecord } from './run-task.js';
import { SETUPS, unavailable } from './setups.js';
import { TASKS } from './tasks.js';

const USAGE = `Usage: pnpm eval [options]

Runs the agent eval against a mock ITFlow.

  --backend <id>       api: Messages API, needs ANTHROPIC_API_KEY and costs money (default)
                       claude-code: Claude Code, uses the limits of your Claude subscription
  --setups <ids>       Comma-separated: ${SETUPS.map((s) => s.id).join(', ')} (default: all)
  --tasks <ids>        Comma-separated task IDs (default: all ${TASKS.length})
  --runs <n>           Runs per task (default: 3)
  --model <id>         Model to run (default: claude-opus-5-6)
  --concurrency <n>    Runs at the same time (default: 4)
  --resume <folder>    Finish an eval that was cut short, with the settings it started with
  --help               Show this text

Tasks: ${TASKS.map((t) => t.id).join(', ')}
`;

class UsageError extends Error {}

function pick<T extends { id: string }>(all: readonly T[], list: string | undefined, kind: string): T[] {
  if (list === undefined) return [...all];
  return [...new Set(list.split(',').map((id) => id.trim()))].map((id) => {
    const found = all.find((item) => item.id === id);
    if (!found) throw new UsageError(`Unknown ${kind} "${id}".`);
    return found;
  });
}

function positive(raw: string, name: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new UsageError(`--${name} must be 1 or more.`);
  return value;
}

const BACKENDS = ['api', 'claude-code'];

function readOptions() {
  try {
    const { values } = parseArgs({
      options: {
        backend: { type: 'string' },
        setups: { type: 'string' },
        tasks: { type: 'string' },
        runs: { type: 'string' },
        model: { type: 'string' },
        concurrency: { type: 'string', default: '4' },
        resume: { type: 'string' },
        help: { type: 'boolean', default: false },
      },
    });
    const { help, resume, concurrency, ...settings } = values;
    if (resume !== undefined && Object.keys(settings).length > 0) {
      throw new UsageError('--resume keeps the settings of the eval; only --concurrency can change.');
    }
    const earlier = resume === undefined ? undefined : readEarlier(resolve(resume));
    const backend = earlier?.info.backend ?? settings.backend ?? 'api';
    if (!BACKENDS.includes(backend)) throw new UsageError(`Unknown backend "${backend}".`);
    return {
      help,
      earlier,
      backend,
      model: earlier?.info.model ?? settings.model ?? 'claude-opus-5-6',
      setups: pick(SETUPS, earlier?.info.setups.join() ?? settings.setups, 'setup'),
      tasks: pick(TASKS, earlier?.info.tasks.join() ?? settings.tasks, 'task'),
      runs: earlier?.info.runs ?? positive(settings.runs ?? '3', 'runs'),
      concurrency: positive(concurrency, 'concurrency'),
    };
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

function readEarlier(directory: string) {
  try {
    return { directory, ...readResults(directory) };
  } catch (error) {
    throw new UsageError(`Cannot resume ${directory}: ${(error as Error).message}`);
  }
}

/** The agent, its name for the report, and what must not end up in the results. */
function openBackend(backend: string): { agent: Agent; name: string; secrets: Array<string | undefined> } {
  if (backend === 'claude-code') {
    try {
      const { version, email } = findClaudeCode();
      return {
        agent: claudeCodeAgent(),
        name: `Claude Code ${version}`,
        // Tool results can name files in the home folder, and with it the user.
        secrets: [email, process.env.CLAUDE_CODE_OAUTH_TOKEN, homedir()],
      };
    } catch (error) {
      throw new UsageError((error as Error).message);
    }
  }
  const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN } = process.env;
  if (!ANTHROPIC_API_KEY && !ANTHROPIC_AUTH_TOKEN) {
    throw new UsageError('Set ANTHROPIC_API_KEY in the environment, or use --backend claude-code.');
  }
  const anthropic = new Anthropic({ maxRetries: 5 });
  return {
    agent: apiAgent((params, signal) => anthropic.messages.stream(params, { signal }).finalMessage()),
    name: 'Messages API',
    secrets: [ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN],
  };
}

function currentCommit(): string {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  return `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? '-dirty' : ''}`;
}

async function main(): Promise<number> {
  const options = readOptions();
  if (options.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const { agent, name, secrets } = openBackend(options.backend);

  const skipped = options.setups.flatMap((setup) => {
    const reason = unavailable(setup);
    return reason ? [{ setup, reason }] : [];
  });
  for (const { setup, reason } of skipped) console.error(`Skipping ${setup.id}: ${reason}`);
  const setups = options.setups.filter((setup) => !skipped.some((s) => s.setup === setup));

  const info: EvalInfo = {
    commit: currentCommit(),
    agent: name,
    model: options.model,
    effort: EFFORT,
    runs: options.runs,
    backend: options.backend,
    setups: options.setups.map(({ id }) => id),
    tasks: options.tasks.map(({ id }) => id),
  };
  const { earlier } = options;
  for (const key of ['commit', 'agent', 'effort'] as const) {
    if (earlier && earlier.info[key] !== info[key]) {
      throw new UsageError(
        `Cannot resume: the eval started with ${key} "${earlier.info[key]}", now it is "${info[key]}".`,
      );
    }
  }
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  const directory =
    earlier?.directory ??
    fileURLToPath(new URL(`results/${stamp}-${info.commit}`, import.meta.url));
  const results = openResults(directory, secrets);
  if (!earlier) results.writeInfo(info);

  const records: RunRecord[] = [...(earlier?.records ?? [])];
  const isDone = (setup: string, task: string, run: number) =>
    records.some((r) => !r.error && r.setup === setup && r.task === task && r.run === run);
  const queue = setups
    .flatMap((setup) =>
      options.tasks.flatMap((task) =>
        Array.from({ length: options.runs }, (_, i) => ({ setup, task, run: i + 1 })),
      ),
    )
    .filter(({ setup, task, run }) => !isDone(setup.id, task.id, run));
  const total = queue.length;
  let finished = 0;
  let limit: string | undefined;
  const work = async () => {
    for (let next = queue.shift(); next && !limit; next = queue.shift()) {
      const record = await runTask({ ...next, model: options.model, agent });
      records.push(record);
      results.addRun(record);
      finished += 1;
      if (record.usageLimit) limit = record.error;
      const outcome = record.error ? 'ERROR' : record.success ? 'ok' : 'FAILED';
      console.error(
        `[${finished}/${total}] ${record.setup} ${record.task} #${record.run}: ${outcome}`,
      );
    }
  };
  await Promise.all(Array.from({ length: options.concurrency }, work));

  // Runs end in any order; the report lists them in the order of the setups and tasks.
  const position = (r: RunRecord) =>
    SETUPS.findIndex((s) => s.id === r.setup) * 1000 + TASKS.findIndex((t) => t.id === r.task);
  records.sort((a, b) => position(a) - position(b) || a.run - b.run);

  // The pass bar is about all tasks, 3 runs each, so a smaller selection never passes it.
  const expectedRuns = Math.max(TASKS.length * 3, options.tasks.length * options.runs);
  const report = renderReport({
    ...info,
    runsPerTask: options.runs,
    expectedRuns,
    setups,
    skipped,
    records,
  });
  results.writeReport(report);
  process.stdout.write(`${report}\nWritten to ${directory}\n`);
  if (limit) {
    console.error(`\nStopped: ${limit}\nFinish it later with: pnpm eval --resume ${directory}`);
  }
  return setups.every((s) => summarize(s, records, expectedRuns).verdict === 'pass') ? 0 : 1;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    if (error instanceof UsageError) process.stderr.write(`${error.message}\n\n${USAGE}`);
    else console.error(error);
    process.exitCode = 2;
  },
);
