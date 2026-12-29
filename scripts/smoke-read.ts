import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ItflowApiError, ItflowClient } from '../src/client.js';
import { parseConfig } from '../src/config.js';

function loadDotEnv(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) {
    return {};
  }
  const env: Record<string, string> = {};
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

const READ_CHECKS: ReadonlyArray<{
  label: string;
  endpoint: string;
  /** The 403 message ITFlow sends when this optional feature is switched off. */
  switchedOff?: RegExp;
}> = [
  { label: 'clients', endpoint: 'clients/read.php' },
  { label: 'contacts', endpoint: 'contacts/read.php' },
  { label: 'locations', endpoint: 'locations/read.php' },
  { label: 'vendors', endpoint: 'vendors/read.php' },
  { label: 'tickets', endpoint: 'tickets/read.php' },
  { label: 'recurring_tickets', endpoint: 'recurring_tickets/read.php' },
  { label: 'ticket_replies', endpoint: 'ticket_replies/read.php' },
  { label: 'projects', endpoint: 'projects/read.php' },
  { label: 'assets', endpoint: 'assets/read.php' },
  { label: 'software', endpoint: 'software/read.php' },
  { label: 'domains', endpoint: 'domains/read.php' },
  { label: 'certificates', endpoint: 'certificates/read.php' },
  { label: 'networks', endpoint: 'networks/read.php' },
  { label: 'racks', endpoint: 'racks/read.php' },
  { label: 'services', endpoint: 'services/read.php' },
  { label: 'documents', endpoint: 'documents/read.php' },
  { label: 'files', endpoint: 'files/read.php' },
  { label: 'folders', endpoint: 'folders/read.php' },
  {
    label: 'kb_articles',
    endpoint: 'kb_articles/read.php',
    switchedOff: /Knowledge Base is switched off/i,
  },
  { label: 'invoices', endpoint: 'invoices/read.php' },
  { label: 'recurring_inv', endpoint: 'recurring_invoices/read.php' },
  { label: 'quotes', endpoint: 'quotes/read.php' },
  { label: 'payments', endpoint: 'payments/read.php' },
  { label: 'products', endpoint: 'products/read.php' },
  { label: 'taxes', endpoint: 'taxes/read.php' },
  { label: 'expenses', endpoint: 'expenses/read.php' },
  { label: 'recurring_exp', endpoint: 'recurring_expenses/read.php' },
  { label: 'revenues', endpoint: 'revenues/read.php' },
  { label: 'transfers', endpoint: 'transfers/read.php' },
  { label: 'accounts', endpoint: 'accounts/read.php' },
  { label: 'contracts', endpoint: 'contracts/read.php' },
  { label: 'calendars', endpoint: 'calendars/read.php' },
  { label: 'events', endpoint: 'events/read.php' },
  { label: 'trips', endpoint: 'trips/read.php' },
  { label: 'tags', endpoint: 'tags/read.php' },
  { label: 'categories', endpoint: 'categories/read.php' },
  { label: 'roles', endpoint: 'roles/read.php' },
  { label: 'agents', endpoint: 'technicians/read.php' },
  { label: 'agent_time', endpoint: 'technicians/time.php' },
];

async function main(): Promise<void> {
  const dotEnv = loadDotEnv(resolve(process.cwd(), '.env'));
  const mergedEnv: Record<string, string | undefined> = {
    ...dotEnv,
    ...process.env,
    ITFLOW_READ_ONLY: 'true',
  };

  const parsed = parseConfig(mergedEnv, []);
  if (parsed.kind !== 'config') {
    return;
  }

  const { config } = parsed;
  const client = new ItflowClient({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    timeoutMs: config.timeoutMs,
  });

  console.error(`Running read-only live smoke test against ${config.baseUrl} ...`);

  let failures = 0;
  for (const check of READ_CHECKS) {
    try {
      const res = await client.list(check.endpoint, { limit: 2, offset: 0 });
      console.error(
        `  [OK]   ${check.label.padEnd(16)} count=${res.count} has_more=${res.has_more}`,
      );
    } catch (error) {
      if (
        error instanceof ItflowApiError &&
        error.status === 403 &&
        check.switchedOff?.test(error.itflowMessage ?? '')
      ) {
        console.error(`  [SKIP] ${check.label.padEnd(16)} ${error.itflowMessage}`);
        continue;
      }
      failures += 1;
      const detail = error instanceof ItflowApiError ? error.message : String(error);
      console.error(`  [FAIL] ${check.label.padEnd(16)} ${detail}`);
    }
  }

  if (failures > 0) {
    console.error(`\nSmoke test completed with ${failures} failure(s).`);
    process.exit(1);
  }
  console.error('\nAll read-only smoke checks passed.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
