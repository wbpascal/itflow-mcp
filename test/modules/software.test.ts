import { describe, expect, it } from 'vitest';
import { softwareTools } from '../../src/modules/docs/software.js';
import { createHarness, created, found } from '../helpers/module-harness.js';

describe('itflow_list_software', () => {
  it('has no software_type filter but still sends the others', async () => {
    const h = createHarness(softwareTools, () => found({ software_id: 1 }));
    expect(softwareTools.find((t) => t.name === 'itflow_list_software')!.inputSchema).not.toHaveProperty(
      'software_type',
    );
    await h.call('itflow_list_software', {
      client_id: 3,
      software_key: 'A-1',
      software_name: 'Office',
      software_type: 'SaaS',
      limit: 10,
      offset: 20,
    });
    expect(h.sent()[0]![2]).toEqual({
      client_id: '3',
      software_key: 'A-1',
      software_name: 'Office',
      limit: '10',
      offset: '20',
    });
  });

  it('keeps software_type on create and update', async () => {
    const h = createHarness(softwareTools, () => created());
    await h.call('itflow_create_software', { client_id: 3, software_name: 'X', software_type: 'SaaS' });
    await h.call('itflow_update_software', { client_id: 3, software_id: 1, software_type: 'Desktop' });
    expect(h.requests.map((r) => (r.body as Record<string, unknown>).software_type)).toEqual([
      'SaaS',
      'Desktop',
    ]);
  });
});
