import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { supportModuleTools } from '../../src/modules/support/index.js';
import { taskApprovalTools } from '../../src/modules/support/task-approvals.js';
import { createHarness, created, tiersOf } from '../helpers/module-harness.js';

describe('task approval tools', () => {
  it('registers three support tools with their tiers, and none that gives an approval', () => {
    expect(tiersOf(supportModuleTools.filter((t) => t.name.endsWith('task_approval')))).toEqual({
      itflow_request_internal_task_approval: 'write',
      itflow_request_client_task_approval: 'external',
      itflow_delete_task_approval: 'destructive',
    });
    expect(supportModuleTools).toEqual(expect.arrayContaining(taskApprovalTools));

    const src = join(import.meta.dirname, '../../src');
    const sources = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) =>
      f.endsWith('.ts'),
    );
    expect(sources.length).toBeGreaterThan(20);
    for (const file of sources) {
      expect(readFileSync(join(src, file), 'utf8'), file).not.toContain('approve.php');
    }
  });

  it('requests internal approval from any Agent or one Agent', async () => {
    const h = createHarness(taskApprovalTools, () => created({ emailed: 1 }));
    const name = 'itflow_request_internal_task_approval';
    expect(await h.call(name, { task_id: 5 })).toEqual({ insert_id: 7, emailed: 1 });
    await h.call(name, { task_id: 5, client_id: 3, approval_required_user_id: 2 });
    expect(h.sent()).toEqual([
      ['POST', 'task_approvals/create.php', { task_id: 5, approval_scope: 'internal', approval_type: 'any' }],
      [
        'POST',
        'task_approvals/create.php',
        {
          task_id: 5,
          client_id: 3,
          approval_scope: 'internal',
          approval_type: 'specific',
          approval_required_user_id: 2,
        },
      ],
    ]);
  });

  it('requests Client approval for every type, and returns emailed: 0', async () => {
    const h = createHarness(taskApprovalTools, () => created({ emailed: 0 }));
    const name = 'itflow_request_client_task_approval';
    expect(await h.call(name, { task_id: 5 })).toEqual({ insert_id: 7, emailed: 0 });
    for (const type of ['any', 'technical', 'billing']) {
      await h.call(name, { task_id: 5, approval_type: type });
    }
    expect(h.requests.map((r) => r.body)).toEqual(
      ['any', 'any', 'technical', 'billing'].map((approval_type) => ({
        task_id: 5,
        approval_scope: 'client',
        approval_type,
      })),
    );
    expect(h.accepts(name, { task_id: 5, approval_type: 'specific' })).toBe(false);
  });

  it('never lets the caller choose the scope', async () => {
    const h = createHarness(taskApprovalTools, () => created());
    await h.call('itflow_request_internal_task_approval', { task_id: 5, approval_scope: 'client' });
    await h.call('itflow_request_client_task_approval', { task_id: 5, approval_scope: 'internal' });
    expect(h.requests.map((r) => (r.body as Record<string, unknown>).approval_scope)).toEqual([
      'internal',
      'client',
    ]);
    for (const tool of taskApprovalTools) {
      expect(tool.inputSchema).not.toHaveProperty('approval_scope');
      expect(tool.idempotent).toBeUndefined();
    }
  });

  it('passes on refusals, and deletes by approval_id', async () => {
    const refused = createHarness(taskApprovalTools, () => ({
      status: 400,
      body: { success: 'False', message: 'Task Patch is done already.' },
    }));
    await expect(
      refused.call('itflow_request_internal_task_approval', { task_id: 5 }),
    ).rejects.toThrow(/done already/);

    const h = createHarness(taskApprovalTools);
    await h.call('itflow_delete_task_approval', { approval_id: 9, client_id: 3 });
    expect(h.sent()).toEqual([
      ['POST', 'task_approvals/delete.php', { approval_id: 9, client_id: 3 }],
    ]);
  });
});
