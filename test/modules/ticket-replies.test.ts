import { describe, expect, it } from 'vitest';
import { supportModuleTools } from '../../src/modules/support/index.js';
import { createHarness, found, noResource } from '../helpers/module-harness.js';

/** Answers reads with a reply of this type, and every write with success. */
function replyHarness(type?: string) {
  const reply = { ticket_reply_id: 7, ticket_reply: 'Old text', ticket_reply_type: type };
  return createHarness(supportModuleTools, (req) =>
    req.method === 'GET' ? found(reply) : { body: { success: 'True', count: 1 } },
  );
}

const read = (query: Record<string, string> = {}) => [
  'GET',
  'ticket_replies/read.php',
  { ticket_reply_id: '7', ...query },
];
const update = (body: Record<string, unknown>) => [
  'POST',
  'ticket_replies/update.php',
  { ticket_reply_id: 7, client_id: 0, ...body },
];

describe('itflow_update_ticket_reply', () => {
  const name = 'itflow_update_ticket_reply';

  it('does not accept the type Public', () => {
    const h = replyHarness('Internal');
    expect(h.accepts(name, { ticket_reply_id: 7, ticket_reply_type: 'Public' })).toBe(false);
    expect(h.accepts(name, { ticket_reply_id: 7, ticket_reply_type: 'Internal' })).toBe(true);
  });

  it('edits the text of an Internal Note after reading its type', async () => {
    const h = replyHarness('Internal');
    await h.call(name, { ticket_reply_id: 7, client_id: 3, ticket_reply: 'New text' });
    expect(h.sent()).toEqual([
      read({ client_id: '3' }),
      update({ client_id: 3, ticket_reply: 'New text' }),
    ]);
  });

  it.each(['Public', 'Client', undefined])(
    'refuses to edit the text of a reply of type %s and sends no update',
    async (type) => {
      const h = replyHarness(type);
      await expect(
        h.call(name, {
          ticket_reply_id: 7,
          ticket_reply: 'New text',
          ticket_reply_time_worked: '00:15:00',
        }),
      ).rejects.toThrow(/Nothing was changed.*itflow_update_ticket_public_reply, an External Action/);
      expect(h.sent()).toEqual([read()]);
    },
  );

  it('sends no update when the reply cannot be read', async () => {
    const h = createHarness(supportModuleTools, () => noResource);
    await expect(h.call(name, { ticket_reply_id: 7, ticket_reply: 'New text' })).rejects.toThrow();
    expect(h.sent()).toEqual([read()]);
  });

  it.each([{}, { ticket_reply: 'New text' }])(
    'turns a Public Reply into an Internal Note, with %o',
    async (text) => {
      const h = replyHarness('Public');
      await h.call(name, { ticket_reply_id: 7, ticket_reply_type: 'Internal', ...text });
      expect(h.sent()).toEqual([update({ ticket_reply_type: 'Internal', ...text })]);
    },
  );

  it('changes only the time worked of a Public Reply', async () => {
    const h = replyHarness('Public');
    await h.call(name, { ticket_reply_id: 7, ticket_reply_time_worked: '00:15:00' });
    expect(h.sent()).toEqual([update({ ticket_reply_time_worked: '00:15:00' })]);
  });
});

describe('itflow_update_ticket_public_reply', () => {
  const name = 'itflow_update_ticket_public_reply';

  it('is an idempotent External Action that says who can read the text and that nothing is emailed', () => {
    const tool = supportModuleTools.find((t) => t.name === name);
    expect(tool).toMatchObject({ module: 'support', tier: 'external', idempotent: true });
    expect(tool?.description).toMatch(/^External Action:.*Client can read.*[Nn]o email is sent/);
  });

  it('requires the new text and has no ticket_reply_type', () => {
    const h = replyHarness('Public');
    expect(h.accepts(name, { ticket_reply_id: 7, ticket_reply_time_worked: '00:15:00' })).toBe(false);
    const tool = supportModuleTools.find((t) => t.name === name);
    expect(Object.keys(tool!.inputSchema)).not.toContain('ticket_reply_type');
  });

  it('edits a Public Reply after reading its type', async () => {
    const h = replyHarness('Public');
    const change = { ticket_reply: 'New text', ticket_reply_time_worked: '00:15:00' };
    await h.call(name, { ticket_reply_id: 7, client_id: 3, ...change });
    expect(h.sent()).toEqual([read({ client_id: '3' }), update({ client_id: 3, ...change })]);
  });

  it.each(['Internal', 'Client', undefined])(
    'refuses a reply of type %s and sends no update',
    async (type) => {
      const h = replyHarness(type);
      await expect(h.call(name, { ticket_reply_id: 7, ticket_reply: 'New text' })).rejects.toThrow(
        /Nothing was changed/,
      );
      expect(h.sent()).toEqual([read()]);
    },
  );
});
