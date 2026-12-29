import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import { EFFORT, type CallModel } from './agent.js';
import { renderReport, summarize } from './report.js';
import { openResults } from './results.js';
import { runTask, type RunRecord } from './run-task.js';
import { SETUPS, unavailable } from './setups.js';
import { TASKS } from './tasks.js';

const USAGE = `Usage: pnpm eval [options]

Runs the agent eval against a mock ITFlow. Needs ANTHROPIC_API_KEY and costs money.

  --setups <ids>       Comma-separated: ${SETUPS.map((s) => s.id).join(', ')} (default: all)
  --tasks <ids>        Comma-separated task IDs (default: all ${TASKS.length})
  --runs <n>           Runs per task (default: 3)
  --model <id>         Model to run (default: claude-opus-5-6)
  --concurrency <n>    Runs at the same time (default: 4)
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

function readOptions() {
  try {
    const { values } = parseArgs({
      options: {
        setups: { type: 'string' },
        tasks: { type: 'string' },
        runs: { type: 'string', default: '3' },
        model: { type: 'string', default: 'claude-opus-5-6' },
        concurrency: { type: 'string', default: '4' },
        help: { type: 'boolean', default: false },
      },
    });
    return {
      help: values.help,
      model: values.model,
      setups: pick(SETUPS, values.setups, 'setup'),
      tasks: pick(TASKS, values.tasks, 'task'),
      runs: positive(values.runs, 'runs'),
      concurrency: positive(values.concurrency, 'concurrency'),
    };
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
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
  const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN } = process.env;
  if (!ANTHROPIC_API_KEY && !ANTHROPIC_AUTH_TOKEN) {
    throw new UsageError('Set ANTHROPIC_API_KEY in the environment.');
  }

  const skipped = options.setups.flatMap((setup) => {
    const reason = unavailable(setup);
    return reason ? [{ setup, reason }] : [];
  });
  for (const { setup, reason } of skipped) console.error(`Skipping ${setup.id}: ${reason}`);
  const setups = options.setups.filter((setup) => !skipped.some((s) => s.setup === setup));

  const anthropic = new Anthropic({ maxRetries: 5 });
  const callModel: CallModel = (params, signal) =>
    anthropic.messages.stream(params, { signal }).finalMessage();

  const commit = currentCommit();
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  const directory = fileURLToPath(new URL(`results/${stamp}-${commit}`, import.meta.url));
  const results = openResults(directory, [ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN]);

  const queue = setups.flatMap((setup) =>
    options.tasks.flatMap((task) =>
      Array.from({ length: options.runs }, (_, i) => ({ setup, task, run: i + 1 })),
    ),
  );
  const total = queue.length;
  const records: RunRecord[] = [];
  const work = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const record = await runTask({ ...next, model: options.model, callModel });
      records.push(record);
      results.addRun(record);
      const outcome = record.error ? 'ERROR' : record.success ? 'ok' : 'FAILED';
      console.error(
        `[${records.length}/${total}] ${record.setup} ${record.task} #${record.run}: ${outcome}`,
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
    commit,
    model: options.model,
    effort: EFFORT,
    runsPerTask: options.runs,
    expectedRuns,
    setups,
    skipped,
    records,
  });
  results.writeReport(report);
  process.stdout.write(`${report}\nWritten to ${directory}\n`);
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
