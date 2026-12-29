import { describe, expect, it } from 'vitest';
import { docsModuleTools } from '../../src/modules/docs/index.js';
import { softwareKeyTools } from '../../src/modules/docs/software-keys.js';
import { createHarness, created, found, noResource, tiersOf } from '../helpers/module-harness.js';

describe('software key tools', () => {
  it('registers four docs tools with their tiers', () => {
    expect(tiersOf(docsModuleTools.filter((t) => /software_keys?$/.test(t.name)))).toEqual({
      itflow_list_software_keys: 'read',
      itflow_create_software_keys: 'write',
      itflow_update_software_key: 'write',
      itflow_delete_software_key: 'destructive',
    });
  });

  it('lists every key without claiming there are more, and accepts none', async () => {
    const keys = Array.from({ length: 50 }, (_, i) => ({ software_key_id: i + 1 }));
    const h = createHarness(softwareKeyTools, () => found(...keys));
    const result = await h.call('itflow_list_software_keys', { software_id: 22, software_key_id: 1 });
    expect(result).toMatchObject({ count: 50, has_more: false });
    expect(h.sent()[0]).toMatchObject([
      'GET',
      'software_keys/read.php',
      { software_id: '22', software_key_id: '1' },
    ]);
    expect(h.accepts('itflow_list_software_keys', { software_key_id: 1 })).toBe(false);

    const empty = createHarness(softwareKeyTools, () => noResource);
    expect(await empty.call('itflow_list_software_keys', { software_id: 22 })).toMatchObject({
      count: 0,
      items: [],
    });
  });

  it('adds keys, returns added, and rejects keys ITFlow would split, cut, or skip', async () => {
    const h = createHarness(softwareKeyTools, () => created({ added: 2 }));
    const name = 'itflow_create_software_keys';
    expect(await h.call(name, { software_id: 22, client_id: 3, keys: ['A-1', 'B-2'] })).toEqual({
      insert_id: 7,
      added: 2,
    });
    expect(h.sent()).toEqual([
      ['POST', 'software_keys/create.php', { software_id: 22, client_id: 3, keys: ['A-1', 'B-2'] }],
    ]);
    expect(h.accepts(name, { software_id: 22, keys: ['x'.repeat(400)] })).toBe(true);
    for (const keys of [[], [''], ['  '], ['A\nB'], ['A\r'], ['A\n'], ['x'.repeat(401)]]) {
      expect(h.accepts(name, { software_id: 22, keys }), JSON.stringify(keys)).toBe(false);
    }

    const none = createHarness(softwareKeyTools, () => ({
      status: 400,
      body: { success: 'False', message: 'No new keys to add - keys was blank.' },
    }));
    await expect(none.call(name, { software_id: 22, keys: ['A-1'] })).rejects.toThrow(/No new keys/);
  });

  it('updates a key and its holders, sending empty lists and returning warnings', async () => {
    const warning = 'Over its seats: 3 of 2.';
    const h = createHarness(softwareKeyTools, () => ({ body: { success: 'True', count: 1, warning } }));
    const name = 'itflow_update_software_key';
    expect(await h.call(name, { software_key_id: 6, asset_ids: [] })).toEqual({ count: 1, warning });
    await h.call(name, { software_key_id: 6, software_key: 'C-3', contact_ids: [1, 2] });
    await expect(h.call(name, { software_key_id: 6, client_id: 3 })).rejects.toThrow(/at least one/);
    expect(h.sent()).toEqual([
      ['POST', 'software_keys/update.php', { software_key_id: 6, asset_ids: [] }],
      ['POST', 'software_keys/update.php', { software_key_id: 6, software_key: 'C-3', contact_ids: [1, 2] }],
    ]);
    expect(h.accepts(name, { software_key_id: 6, software_key: '' })).toBe(false);
  });

  it('deletes a key', async () => {
    const h = createHarness(softwareKeyTools);
    await h.call('itflow_delete_software_key', { software_key_id: 6 });
    expect(h.sent()).toEqual([['POST', 'software_keys/delete.php', { software_key_id: 6 }]]);
  });
});
