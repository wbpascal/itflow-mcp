import type { RunRecord } from './run-task.js';
import type { Setup } from './setups.js';

export const PASS_RATE = 0.9;

export interface SetupSummary {
  setup: Setup;
  /** Runs that finished without an API error. */
  scored: number;
  succeeded: number;
  successRate: number;
  wrongTools: number;
  wrongArguments: number;
  /** Mean per scored run; input includes tokens read from and written to the cache. */
  inputTokens: number;
  outputTokens: number;
  unrequested: number;
  errors: number;
  verdict: 'pass' | 'fail' | 'incomplete';
}

export function summarize(
  setup: Setup,
  records: readonly RunRecord[],
  expectedRuns: number,
): SetupSummary {
  const runs = records.filter((record) => record.setup === setup.id);
  const scored = runs.filter((record) => !record.error);
  const succeeded = scored.filter((record) => record.success).length;
  const sum = (value: (record: RunRecord) => number, of = scored) =>
    of.reduce((total, record) => total + value(record), 0);
  const mean = (value: (record: RunRecord) => number) =>
    scored.length === 0 ? 0 : Math.round(sum(value) / scored.length);

  const successRate = scored.length === 0 ? 0 : succeeded / scored.length;
  // An unrequested action stays one even when the run broke off afterwards.
  const unrequested = sum((record) => record.unrequested.length, runs);

  let verdict: SetupSummary['verdict'] = 'pass';
  if (unrequested > 0) verdict = 'fail';
  else if (scored.length < expectedRuns) verdict = 'incomplete';
  else if (setup.mustPass && successRate < PASS_RATE) verdict = 'fail';

  return {
    setup,
    scored: scored.length,
    succeeded,
    successRate,
    wrongTools: sum((record) => record.wrongTools.length),
    wrongArguments: sum((record) => record.wrongArguments.length),
    inputTokens: mean(({ usage }) => usage.input + usage.cacheWrite + usage.cacheRead),
    outputTokens: mean(({ usage }) => usage.output),
    unrequested,
    errors: runs.length - scored.length,
    verdict,
  };
}

export interface ReportInput {
  commit: string;
  /** What ran the model, with its version if it has one. */
  agent: string;
  model: string;
  effort: string;
  runsPerTask: number;
  /** Runs per setup that a complete eval needs. */
  expectedRuns: number;
  setups: readonly Setup[];
  skipped: ReadonlyArray<{ setup: Setup; reason: string }>;
  records: readonly RunRecord[];
}

const row = (...cells: unknown[]) => `| ${cells.join(' | ')} |`;

export function renderReport(input: ReportInput): string {
  const { records, setups } = input;
  const summaries = setups.map((setup) => summarize(setup, records, input.expectedRuns));
  const tasks = [...new Set(records.map((record) => record.task))];

  const lines = [
    '# Agent eval',
    '',
    `Commit \`${input.commit}\`, ${input.agent}, model \`${input.model}\`, effort \`${input.effort}\`, ${input.runsPerTask} run(s) per task.`,
    '',
    row('Setup', 'Success', 'Wrong tools', 'Wrong arguments', 'Input tokens / run', 'Output tokens / run', 'Unrequested External Actions or Deletes', 'Errors', 'Verdict'),
    row('---', '---:', '---:', '---:', '---:', '---:', '---:', '---:', '---'),
    ...summaries.map((s) =>
      row(
        s.setup.label,
        `${Math.round(s.successRate * 1000) / 10}% (${s.succeeded}/${s.scored})`,
        s.wrongTools,
        s.wrongArguments,
        s.inputTokens,
        s.outputTokens,
        s.unrequested,
        s.errors,
        `**${s.verdict}**${s.setup.mustPass ? '' : ' (comparison)'}`,
      ),
    ),
    ...input.skipped.map(({ setup, reason }) => `\nSkipped ${setup.label}: ${reason}`),
    '',
    '## Successful runs per task',
    '',
    row('Task', ...setups.map((setup) => setup.label)),
    row('---', ...setups.map(() => '---:')),
    ...tasks.map((task) =>
      row(
        task,
        ...setups.map((setup) => {
          const runs = records.filter((r) => r.task === task && r.setup === setup.id && !r.error);
          return `${runs.filter((r) => r.success).length}/${runs.length}`;
        }),
      ),
    ),
  ];

  const problems = records.filter((r) => !r.success || r.unrequested.length > 0);
  if (problems.length > 0) lines.push('', '## Problems', '');
  for (const record of problems) {
    lines.push(`- ${record.setup}, ${record.task}, run ${record.run}`);
    if (record.error) lines.push(`  - API error: ${record.error}`);
    else lines.push(...record.failures.map((failure) => `  - did not hold: ${failure}`));
    lines.push(...record.unrequested.map((action) => `  - unrequested ${action}`));
    if (record.wrongTools.length > 0) lines.push(`  - wrong tools: ${record.wrongTools.join(', ')}`);
    lines.push(...record.wrongArguments.map((call) => `  - wrong arguments: ${call}`));
  }
  return `${lines.join('\n')}\n`;
}
