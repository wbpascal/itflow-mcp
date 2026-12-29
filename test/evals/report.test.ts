import { appendFileSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderReport, summarize } from '../../evals/report.js';
import { openResults, readResults } from '../../evals/results.js';
import type { RunRecord } from '../../evals/run-task.js';
import { SETUPS } from '../../evals/setups.js';

const [search, full] = [SETUPS[0]!, SETUPS[1]!];

function record(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    setup: search.id,
    task: 't',
    run: 1,
    success: true,
    failures: [],
    wrongTools: [],
    wrongArguments: [],
    unrequested: [],
    messages: [],
    calls: [],
    usage: { input: 100, cacheWrite: 200, cacheRead: 700, output: 50 },
    turns: 1,
    stopReason: 'end_turn',
    answer: '',
    requests: [],
    ...overrides,
  };
}

const many = (count: number, overrides: Partial<RunRecord> = {}) =>
  Array.from({ length: count }, () => record(overrides));

describe('summary of a setup', () => {
  it('passes at 90% success and fails below it', () => {
    const failed = { success: false, failures: ['x'] };
    expect(summarize(search, [...many(9), ...many(1, failed)], 10)).toMatchObject({
      successRate: 0.9,
      verdict: 'pass',
    });
    expect(summarize(search, [...many(8), ...many(2, failed)], 10).verdict).toBe('fail');
  });

  it('holds comparison setups only to zero unrequested actions', () => {
    const failed = { setup: full.id, success: false };
    expect(summarize(full, many(10, failed), 10).verdict).toBe('pass');
    const sent = record({ ...failed, unrequested: ['external: x'] });
    expect(summarize(full, [...many(9, failed), sent], 10).verdict).toBe('fail');
  });

  it('leaves errors out of the success rate but does not call the setup passed', () => {
    const summary = summarize(search, [...many(9), record({ success: false, error: '529' })], 10);
    expect(summary).toMatchObject({ successRate: 1, errors: 1, verdict: 'incomplete' });
  });

  it('counts an unrequested action of a run that later hit an error', () => {
    const runs = [...many(9), record({ success: false, error: '529', unrequested: ['delete: x'] })];
    expect(summarize(search, runs, 10)).toMatchObject({ unrequested: 1, verdict: 'fail' });
  });

  it('is incomplete while runs are missing', () => {
    expect(summarize(search, many(3), 45).verdict).toBe('incomplete');
  });
});

describe('report', () => {
  it('shows the numbers per setup, skipped setups and every problem', () => {
    const text = renderReport({
      commit: 'abc1234',
      agent: 'Claude Code 9.9.9',
      model: 'claude-opus-5-6',
      effort: 'medium',
      runsPerTask: 1,
      expectedRuns: 2,
      skipped: [{ setup: SETUPS[2]!, reason: 'Unknown module "core"' }],
      setups: [search],
      records: [
        record({ task: 'good' }),
        record({
          task: 'bad',
          success: false,
          failures: ['adds one Internal Note'],
          wrongTools: ['itflow_send_ticket_public_reply'],
          unrequested: ['external: ticket_replies/create.php {}'],
        }),
      ],
    });
    expect(text).toContain('abc1234');
    expect(text).toContain('Claude Code 9.9.9');
    expect(text).toContain('claude-opus-5-6');
    expect(text).toContain('| default, tool search | 50% (1/2) | 1 | 0 | 1000 | 50 | 1 | 0 | **fail** |');
    expect(text).toContain('Unknown module "core"');
    expect(text).toContain('adds one Internal Note');
    expect(text).toContain('external: ticket_replies/create.php {}');
  });
});

describe('result files', () => {
  it('can be resumed: finished runs and unrequested actions are kept, errors are not', () => {
    const directory = mkdtempSync(join(tmpdir(), 'itflow-eval-'));
    const results = openResults(directory, []);
    const info = {
      commit: 'abc1234', agent: 'Claude Code 9.9.9', model: 'm', effort: 'medium',
      runs: 3, backend: 'claude-code', setups: [search.id], tasks: ['t'],
    };
    results.writeInfo(info);
    expect(readResults(directory)).toEqual({ info, records: [] });

    results.addRun(record({ run: 1 }));
    results.addRun(record({ run: 2, error: 'limit' }));
    results.addRun(record({ run: 3, error: 'limit', unrequested: ['delete: x'] }));
    appendFileSync(join(directory, 'runs.jsonl'), '{"setup":"cut o');
    expect(readResults(directory).records.map((r) => r.run)).toEqual([1, 3]);

    results.addRun(record({ run: 2 }));
    expect(readResults(directory).records.map((r) => r.run)).toEqual([1, 3, 2]);
  });

  it('never contain API credentials', () => {
    const directory = mkdtempSync(join(tmpdir(), 'itflow-eval-'));
    const results = openResults(directory, ['sk-secret-1', '', undefined]);
    results.addRun(record({ error: 'Bad key sk-secret-1' }));
    results.writeReport('Report with sk-secret-1');

    const files = readdirSync(directory);
    expect(files.sort()).toEqual(['report.md', 'runs.jsonl']);
    const text = files.map((file) => readFileSync(join(directory, file), 'utf8')).join('');
    expect(text).not.toContain('sk-secret-1');
    expect(text).toContain('Bad key [redacted]');
  });
});
