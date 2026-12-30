import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config.js';
import { CORE_PRESET_TOOL_NAMES } from '../src/modules/index.js';
import { createItflowServer } from '../src/server.js';

const EVERY_TIER = ['--allow-external-actions', '--allow-destructive'];

function toolNames(modules: string | undefined, ...flags: string[]): string[] {
  const parsed = parseConfig(
    { ITFLOW_URL: 'https://itflow.example.com', ITFLOW_API_KEY: 'key', ITFLOW_MODULES: modules },
    flags,
  );
  if (parsed.kind !== 'config') throw new Error('Expected a config');
  return createItflowServer({ config: parsed.config }).registeredTools.map((tool) => tool.name);
}

const sorted = (names: Iterable<string>) => [...names].sort();
const union = (...lists: string[][]) => sorted(new Set(lists.flat()));

describe('Core Preset', () => {
  it('has at most 40 tools with every tier enabled, all of which exist', () => {
    const names = toolNames('core', ...EVERY_TIER);
    // A name without a tool is missing from the registered ones.
    expect(sorted(names)).toEqual(sorted(CORE_PRESET_TOOL_NAMES));
    expect(names.length).toBeLessThanOrEqual(40);
  });

  it('covers looking up Clients, working on Tickets, and documentation', () => {
    const names = toolNames('core');
    for (const name of [
      'itflow_list_clients',
      'itflow_update_ticket',
      'itflow_list_agents',
      'itflow_create_document',
    ]) {
      expect(names).toContain(name);
    }
    expect(names).not.toContain('itflow_list_projects');
    expect(names).not.toContain('itflow_list_invoices');
  });

  it('has no tool to Archive or Delete, as the server instructions say', () => {
    const names = toolNames('core', ...EVERY_TIER);
    expect(names.filter((name) => /_(archive|unarchive|delete)_/.test(name))).toEqual([]);
  });

  it('follows the safety tiers', () => {
    const publicReply = 'itflow_send_ticket_public_reply';
    expect(toolNames('core')).not.toContain(publicReply);
    expect(toolNames('core', '--allow-external-actions')).toContain(publicReply);

    const readOnly = toolNames('core', '--read-only', ...EVERY_TIER);
    expect(readOnly).toContain('itflow_get_ticket');
    expect(readOnly.filter((name) => !/^itflow_(list|get)_/.test(name))).toEqual([]);
  });

  it('adds to Modules without registering a tool twice', () => {
    // McpServer refuses duplicate names, so an overlap would already throw here.
    for (const modules of ['billing', 'support', 'clients,docs']) {
      expect(sorted(toolNames(`core,${modules}`))).toEqual(
        union(toolNames('core'), toolNames(modules)),
      );
    }
  });

  it('changes nothing next to all, in either order', () => {
    expect(toolNames('core,all')).toEqual(toolNames('all'));
    expect(toolNames('all,core')).toEqual(toolNames('all'));
  });

  it('is not part of the default profile', () => {
    expect(toolNames(undefined)).toEqual(toolNames('clients,support,docs'));
  });
});
