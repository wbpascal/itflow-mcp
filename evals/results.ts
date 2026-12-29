import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RunRecord } from './run-task.js';

/**
 * Writes the result files. Credentials are never put into a record on purpose; the
 * redaction is there for one that shows up anyway, for example in an error message.
 */
export function openResults(directory: string, secrets: ReadonlyArray<string | undefined>) {
  mkdirSync(directory, { recursive: true });
  const redact = (text: string) =>
    secrets.reduce<string>((clean, secret) => (secret ? clean.replaceAll(secret, '[redacted]') : clean), text);

  return {
    /** Written as soon as a run ends, so an aborted eval keeps its finished runs. */
    addRun(record: RunRecord) {
      appendFileSync(join(directory, 'runs.jsonl'), `${redact(JSON.stringify(record))}\n`);
    },
    writeReport(report: string) {
      writeFileSync(join(directory, 'report.md'), redact(report));
    },
  };
}
