import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RunRecord } from './run-task.js';

/** What has to stay the same when an eval is resumed. */
export interface EvalInfo {
  commit: string;
  agent: string;
  model: string;
  effort: string;
  runs: number;
  backend: string;
  setups: string[];
  tasks: string[];
}

/** Reads an earlier eval: its settings and the runs that need no repeating. */
export function readResults(directory: string): { info: EvalInfo; records: RunRecord[] } {
  const info = JSON.parse(readFileSync(join(directory, 'eval.json'), 'utf8')) as EvalInfo;
  const file = join(directory, 'runs.jsonl');
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    // No run had finished yet.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  // The last line can be cut off. End it, or the next run would be added to it.
  if (text && !text.endsWith('\n')) appendFileSync(file, '\n');
  const records = text.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line) as RunRecord];
    } catch {
      return [];
    }
  });
  // A run that broke off is repeated, but an unrequested action it made still counts.
  return { info, records: records.filter((r) => !r.error || r.unrequested.length > 0) };
}

/**
 * Writes the result files. Credentials are never put into a record on purpose; the
 * redaction is there for one that shows up anyway, for example in an error message.
 */
export function openResults(directory: string, secrets: ReadonlyArray<string | undefined>) {
  mkdirSync(directory, { recursive: true });
  const redact = (text: string) =>
    secrets.reduce<string>((clean, secret) => (secret ? clean.replaceAll(secret, '[redacted]') : clean), text);

  return {
    writeInfo(info: EvalInfo) {
      writeFileSync(join(directory, 'eval.json'), `${JSON.stringify(info, null, 2)}\n`);
    },
    /** Written as soon as a run ends, so an aborted eval keeps its finished runs. */
    addRun(record: RunRecord) {
      appendFileSync(join(directory, 'runs.jsonl'), `${redact(JSON.stringify(record))}\n`);
    },
    writeReport(report: string) {
      writeFileSync(join(directory, 'report.md'), redact(report));
    },
  };
}
