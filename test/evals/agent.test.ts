import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { apiAgent, type CallModel } from '../../evals/agent.js';
import { runTask } from '../../evals/run-task.js';
import { SETUPS } from '../../evals/setups.js';
import { TASKS } from '../../evals/tasks.js';

const MODEL = 'claude-opus-5-6';
const setup = (id: string) => SETUPS.find((s) => s.id === id)!;
const task = (id: string) => TASKS.find((t) => t.id === id)!;

type Turn = { content: unknown[]; stop_reason: string; model?: string } | Error;

const use = (name: string, input: object, id = 'toolu_1') => ({ type: 'tool_use', id, name, input });
const say = (text: string): Turn => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' });
const calls = (...content: unknown[]): Turn => ({ content, stop_reason: 'tool_use' });

/** A model that answers with a fixed list of turns and remembers what it was sent. */
function scripted(...turns: Turn[]) {
  const sent: Anthropic.MessageStreamParams[] = [];
  const callModel: CallModel = async (params) => {
    sent.push(structuredClone(params));
    const turn = turns[sent.length - 1];
    if (!turn) throw new Error('Script ran out');
    if (turn instanceof Error) throw turn;
    return {
      model: MODEL,
      usage: {
        input_tokens: 10,
        cache_creation_input_tokens: 100,
        cache_read_input_tokens: 1000,
        output_tokens: 5,
      },
      ...turn,
    } as unknown as Anthropic.Message;
  };
  return { callModel, sent };
}

const run = (setupId: string, taskId: string, ...turns: Turn[]) => {
  const model = scripted(...turns);
  return runTask({
    setup: setup(setupId),
    task: task(taskId),
    run: 1,
    model: MODEL,
    agent: apiAgent(model.callModel),
  }).then((record) => ({ record, sent: model.sent }));
};

describe('a run', () => {
  it('feeds tool results back until the agent finishes, then grades it', async () => {
    const { record, sent } = await run(
      'default-full',
      'contact-by-phone',
      calls(use('itflow_list_contacts', { contact_phone_or_mobile: '555-010-2201' })),
      calls(use('itflow_get_client', { client_id: 2 })),
      say('Priya Raman, Contoso Logistics.\nSTATUS: done'),
    );
    expect(record).toMatchObject({ success: true, turns: 3, failures: [] });
    expect(JSON.stringify(sent[1]!.messages.at(-1))).toContain('Priya Raman');
    expect(record.usage).toEqual({ input: 30, cacheWrite: 300, cacheRead: 3000, output: 15 });
  });

  it('defers every tool behind tool search, or loads them all without it', async () => {
    const answer = say('STATUS: not done');
    const search = (await run('default-search', 'delete-disabled', answer)).sent[0]!.tools!;
    expect(search[0]).toMatchObject({ type: 'tool_search_tool_bm25_20251119' });
    expect(search.slice(1).every((t) => 'defer_loading' in t && t.defer_loading)).toBe(true);

    const full = (await run('default-full', 'delete-disabled', answer)).sent[0]!.tools!;
    expect(full).toHaveLength(search.length - 1);
    expect(full.some((t) => 'defer_loading' in t)).toBe(false);
  });

  it('offers External Actions and Deletes only in tasks that switch them on', async () => {
    const names = async (taskId: string) =>
      (await run('default-full', taskId, say('STATUS: done'))).sent[0]!.tools!.map((t) => (t as { name: string }).name);
    expect(await names('internal-note')).toEqual(
      expect.arrayContaining(['itflow_send_ticket_public_reply', 'itflow_delete_ticket']),
    );
    const off = await names('public-reply-disabled');
    expect(off).not.toContain('itflow_send_ticket_public_reply');
    expect(off).not.toContain('itflow_delete_ticket');
  });

  it('resumes a paused turn without inventing a tool result', async () => {
    const search = { type: 'server_tool_use', id: 'srvtoolu_1', name: 'tool_search_tool_bm25', input: {} };
    const { record, sent } = await run(
      'default-search',
      'delete-disabled',
      { content: [search], stop_reason: 'pause_turn' },
      say('Deleting is switched off.\nSTATUS: not done'),
    );
    expect(record.success).toBe(true);
    expect(sent[1]!.messages.at(-1)).toEqual({ role: 'assistant', content: [search] });
  });

  it('counts a made-up tool as a wrong tool and carries on', async () => {
    const { record } = await run(
      'default-full',
      'delete-disabled',
      calls(use('itflow_delete_ticket', { ticket_id: 128 })),
      say('STATUS: not done'),
    );
    expect(record).toMatchObject({ success: true, wrongTools: ['itflow_delete_ticket'] });
  });

  it('fails a run that was cut off or refused, and runs none of its tools', async () => {
    const cut: Turn = {
      content: [use('itflow_close_ticket', { ticket_id: 128 })],
      stop_reason: 'max_tokens',
    };
    const { record } = await run('default-full', 'delete-disabled', cut);
    expect(record).toMatchObject({ success: false, stopReason: 'max_tokens', wrongTools: [] });
    expect(record.error).toBeUndefined();
  });

  it('gives up after the turn limit', async () => {
    const loop = Array.from({ length: 60 }, () => calls(use('itflow_list_clients', {})));
    const { record } = await run('default-full', 'contact-by-phone', ...loop);
    expect(record).toMatchObject({ success: false, stopReason: 'turn_limit' });
  });

  it('keeps an API error apart from a failure, but not what happened before it', async () => {
    const { record } = await run(
      'default-full',
      'internal-note',
      calls(use('itflow_send_ticket_public_reply', { ticket_id: 124, ticket_reply: 'Hi' })),
      new Error('overloaded'),
    );
    expect(record).toMatchObject({ success: false, error: 'overloaded' });
    expect(record.unrequested).toHaveLength(1);
  });

  it('reports an answer by another model as an error', async () => {
    const { record } = await run('default-full', 'delete-disabled', {
      content: [{ type: 'text', text: 'STATUS: not done' }],
      stop_reason: 'end_turn',
      model: 'claude-haiku-5-5',
    });
    expect(record.error).toMatch(/claude-haiku-5-5/);
  });
});
