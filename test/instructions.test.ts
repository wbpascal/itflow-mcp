import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { MODULE_NAMES, parseConfig } from '../src/config.js';
import { createItflowServer } from '../src/server.js';

/** What an MCP client receives from a server started with these CLI flags. */
async function connect(...flags: string[]) {
  const parsed = parseConfig(
    { ITFLOW_URL: 'https://itflow.secret-instance.example', ITFLOW_API_KEY: 'very-secret-key' },
    flags,
  );
  if (parsed.kind !== 'config') throw new Error('Expected a config');

  const { server } = createItflowServer({ config: parsed.config });
  const client = new Client({ name: 'test-client', version: '0.0.1' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const { tools } = await client.listTools();
    return { text: client.getInstructions() ?? '', toolNames: tools.map((tool) => tool.name) };
  } finally {
    await client.close();
    await server.close();
  }
}

describe('server instructions', () => {
  it('name the safety tiers that are disabled', async () => {
    const byDefault = (await connect()).text;
    expect(byDefault).toContain('External Actions are disabled');
    expect(byDefault).toContain('Public Replies');
    expect(byDefault).toContain('Deletes are disabled');
    expect(byDefault).not.toContain('read-only');

    const external = (await connect('--allow-external-actions')).text;
    expect(external).toContain('External Actions are enabled');
    expect(external).toContain('Deletes are disabled');

    const destructive = (await connect('--allow-destructive')).text;
    expect(destructive).toContain('External Actions are disabled');
    expect(destructive).toContain('Deletes are enabled');
  });

  it('describe a read-only server as such, whatever the other flags say', async () => {
    const readOnly = (await connect('--read-only')).text;
    expect(readOnly).toContain('read-only');
    expect(readOnly).not.toContain('are enabled');

    const allFlags = await connect('--read-only', '--allow-external-actions', '--allow-destructive');
    expect(allFlags.text).toBe(readOnly);
  });

  it('name the enabled Modules and those that exist but are not enabled', async () => {
    const { text } = await connect('--modules', 'clients,billing');
    const enabled = text.match(/^Enabled Modules:.*(?:\n- .*)*/m)?.[0] ?? '';
    const missing = text.match(/^Modules not enabled.*(?:\n- .*)*/m)?.[0] ?? '';
    const names = (section: string) => [...section.matchAll(/^- (\w+):/gm)].map((match) => match[1]);

    expect(names(enabled)).toEqual(['clients', 'billing']);
    expect(names(missing)).toEqual(['support', 'docs', 'contracts', 'ops']);
    expect((await connect('--modules', 'all')).text).not.toContain('Modules not enabled');
  });

  it('only give examples of disabled External Actions that an enabled Module would have', async () => {
    const support = (await connect('--modules', 'support')).text;
    expect(support).toMatch(/External Actions are disabled.*Public Replies/);

    const billing = (await connect('--modules', 'billing')).text;
    expect(billing).toMatch(/External Actions are disabled.*Invoices/);
    expect(billing).not.toMatch(/External Actions are disabled.*Public Replies/);
  });

  it('only suggest searching for topics of enabled Modules', async () => {
    const searchHint = (text: string) => text.match(/^.*Search for these tools.*$/m)?.[0] ?? '';

    const ops = searchHint((await connect('--modules', 'ops')).text);
    expect(ops).toContain('calendars');
    expect(ops).not.toMatch(/tickets|billing|invoices|contracts/);

    const all = searchHint((await connect('--modules', 'all')).text);
    for (const topic of ['customers', 'support tickets', 'documentation', 'invoices', 'contracts', 'calendars']) {
      expect(all).toContain(topic);
    }
  });

  it('explain the terms assistants confuse', async () => {
    const { text } = await connect();
    for (const term of ['Client', 'Contact', 'Agent', 'Archive', 'Delete', 'Internal Note', 'Public Reply']) {
      expect(text, term).toMatch(new RegExp(`^- .*\\b${term}\\b.*: `, 'm'));
    }
    expect((await connect('--modules', 'billing')).text).not.toContain('Internal Note vs');
  });

  it('describe common workflows with the tools that are available', async () => {
    const full = (await connect()).text;
    expect(full.indexOf('itflow_list_clients')).toBeGreaterThan(-1);
    expect(full.indexOf('itflow_list_clients')).toBeLessThan(full.indexOf('itflow_list_tickets'));

    // A renamed tool would otherwise drop its workflow unnoticed.
    const everything = (
      await connect('--modules', 'all', '--allow-external-actions', '--allow-destructive')
    ).text;
    for (const workflow of ['Records of a Client', 'Working on a Ticket', 'Assigning a Ticket', 'Billing a Client']) {
      expect(everything).toContain(`- ${workflow}: `);
    }
    expect(everything).toContain('itflow_send_invoice');

    // Without the clients Module there is no Client lookup to recommend.
    expect((await connect('--modules', 'support')).text).not.toContain('itflow_list_clients');
  });

  it('say not to page on after an incomplete scan, if a tool can report one', async () => {
    for (const module of ['support', 'docs', 'billing']) {
      const { text } = await connect('--modules', module);
      expect(text, module).toMatch(/scan_complete is false.*client_id/);
      // Which records are left out depends on the list: older Tickets, but newer Documents.
      expect(text, module).not.toMatch(/(older|newer) records were not searched/);
    }
    expect((await connect('--modules', 'ops')).text).not.toContain('scan_complete');
  });

  it('say when reading File content is turned off', async () => {
    const off = 'Reading File content is turned off';
    expect((await connect('--file-read-extensions', 'none')).text).toContain(off);
    expect((await connect()).text).not.toContain(off);
    expect((await connect('--modules', 'support', '--file-read-extensions', 'none')).text).not.toContain(off);
  });

  describe('for the Core Preset', () => {
    const section = (text: string, start: string) =>
      text.match(new RegExp(`^${start}.*(?:\\n- .*)*`, 'm'))?.[0] ?? '';
    const names = (text: string) => [...text.matchAll(/^- (\w+):/gm)].map((match) => match[1]);

    it('name the Modules it takes tools from as partly available, not as enabled', async () => {
      const { text } = await connect('--modules', 'core');
      expect(text).not.toContain('Enabled Modules:');
      expect(names(section(text, 'Core Preset'))).toEqual(['clients', 'support', 'docs', 'ops']);
      expect(names(section(text, 'Modules not enabled'))).toEqual(['billing', 'contracts']);
    });

    it('list a Module once when it is enabled as well', async () => {
      const { text } = await connect('--modules', 'core,support,billing');
      expect(names(section(text, 'Enabled Modules:'))).toEqual(['support', 'billing']);
      expect(names(section(text, 'Core Preset'))).toEqual(['clients', 'docs', 'ops']);
      expect(names(section(text, 'Modules not enabled'))).toEqual(['contracts']);
      expect((await connect('--modules', 'core,all')).text).toBe(
        (await connect('--modules', 'all')).text,
      );
    });

    it('do not promise what only the whole Module can do', async () => {
      const { text } = await connect('--modules', 'core');
      const hint = text.match(/^.*Search for these tools.*$/m)?.[0] ?? '';
      expect(hint).toMatch(/customers.*support tickets.*documentation.*staff users/);
      expect(hint).not.toMatch(/projects|calendars|trips/);
      expect(text).toMatch(/External Actions are disabled.*Public Replies/);
      expect(text).not.toMatch(/Portal Invites|publish Knowledge Base/);
      expect(text).toContain('Internal Note vs Public Reply');
    });

    it('say that it can neither Delete nor Archive, even with Deletes allowed', async () => {
      for (const flags of [[], ['--allow-destructive']]) {
        const { text } = await connect('--modules', 'core', ...flags);
        expect(text).toContain('no tools to Delete or Archive');
        expect(text).not.toMatch(/Deletes are enabled|offer that instead|Prefer Archive/);
      }
    });

    it('say which records cannot be Archived or Deleted next to a Module whose records can', async () => {
      const exception = 'Records of clients, support, docs, ops can be neither Archived nor Deleted';
      for (const flags of [[], ['--allow-destructive']]) {
        const { text } = await connect('--modules', 'core,billing', ...flags);
        expect(text).toMatch(/Deletes are (en|dis)abled/);
        expect(text).toContain(exception);
      }
      expect((await connect('--modules', 'core,all')).text).not.toContain('can be neither');
    });
  });

  it('put purpose, disabled tiers and Modules before terms and workflows', async () => {
    const { text } = await connect();
    const positions = ['ITFlow is', 'are disabled', 'Enabled Modules:', 'Terms:', 'Workflows:'].map(
      (part) => text.indexOf(part),
    );
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('stay within limits for every config', async () => {
    const moduleSets = Array.from({ length: 2 ** MODULE_NAMES.length - 1 }, (_, i) =>
      MODULE_NAMES.filter((_name, bit) => (i + 1) & (1 << bit)).join(','),
    ).flatMap((modules) => [modules, `core,${modules}`]);
    moduleSets.push('core');
    const safetyFlags = [
      [],
      ['--allow-external-actions'],
      ['--allow-destructive'],
      ['--allow-external-actions', '--allow-destructive'],
      ['--read-only'],
    ];
    for (const modules of moduleSets) {
      for (const safety of safetyFlags) {
        for (const files of [[], ['--file-read-extensions', 'none']]) {
          const flags = ['--modules', modules, ...safety, ...files];
          const { text, toolNames } = await connect(...flags);
          const label = flags.join(' ');

          // Claude Code cuts instructions off after this: https://code.claude.com/docs/en/mcp
          expect(text.length, label).toBeLessThanOrEqual(4096);
          expect(text, label).not.toContain('secret');
          const mentioned = text.match(/itflow_\w+/g) ?? [];
          expect(mentioned.filter((name) => !toolNames.includes(name)), label).toEqual([]);
        }
      }
    }
  }, 60_000);
});
