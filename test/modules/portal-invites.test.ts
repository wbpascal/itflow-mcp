import { describe, expect, it } from 'vitest';
import { clientsModuleTools } from '../../src/modules/clients/index.js';
import { portalInviteTools } from '../../src/modules/clients/portal-invites.js';
import type { MockResponseSpec } from '../helpers/mock-fetch.js';
import { createHarness, found, noResource, tiersOf } from '../helpers/module-harness.js';

const contact = {
  contact_id: '4',
  contact_client_id: '3',
  contact_name: 'Ada Example',
  contact_email: 'ada@example.com',
  contact_archived_at: null,
  contact_billing: '1',
  contact_technical: '1',
};

function inviteHarness(read: MockResponseSpec, send: MockResponseSpec = { body: {} }) {
  return createHarness(portalInviteTools, (req) => (req.method === 'GET' ? read : send));
}

const invite = 'itflow_invite_contact_to_portal';

describe('portal invite tools', () => {
  it('registers three clients tools with their tiers', () => {
    expect(tiersOf(clientsModuleTools.filter((t) => t.name.includes('portal')))).toEqual({
      itflow_list_portal_invites: 'read',
      itflow_invite_contact_to_portal: 'external',
      itflow_cancel_portal_invite: 'write',
    });
    const tool = portalInviteTools.find((t) => t.name === invite)!;
    expect(Object.keys(tool.inputSchema)).toEqual(['client_id', 'contact_id']);
    expect(tool.idempotent).toBeUndefined();
    expect(tool.description).toMatch(/^External Action:/);
  });

  it('lists every waiting invite without claiming there are more', async () => {
    const invites = Array.from({ length: 60 }, (_, i) => ({ invite_id: i + 1 }));
    const h = createHarness(portalInviteTools, () => found(...invites));
    const result = await h.call('itflow_list_portal_invites', { client_id: 3 });
    expect(result).toMatchObject({ count: 60, limit: 60, has_more: false });
    expect(h.sent()[0]).toMatchObject(['GET', 'portal_invites/read.php', { client_id: '3' }]);
    expect(h.accepts('itflow_list_portal_invites', {})).toBe(false);
  });

  it.each(['invited', 'resent'])('sends the address on the Contact and returns %s', async (state) => {
    const h = inviteHarness(found(contact), {
      body: { success: 'True', count: '1', invite: state, data: [{ insert_id: 12 }] },
    });
    expect(await h.call(invite, { client_id: 3, contact_id: 4, technical: 1 })).toEqual({
      invite: state,
      invite_id: 12,
      contact_id: 4,
      contact_name: 'Ada Example',
      contact_email: 'ada@example.com',
    });
    // Exact bodies: no billing or technical role is ever sent.
    expect(h.sent()).toEqual([
      ['GET', 'contacts/read.php', { contact_id: '4', client_id: '3' }],
      [
        'POST',
        'portal_invites/create.php',
        { client_id: 3, email: 'ada@example.com', name: 'Ada Example' },
      ],
    ]);
  });

  it('returns skipped with the reason instead of an error', async () => {
    const message = 'Not invited - they sign in already.';
    const h = inviteHarness(found(contact), {
      body: { success: 'True', count: '0', invite: 'skipped', message },
    });
    const result = await h.call(invite, { client_id: 3, contact_id: 4 });
    expect(result).toMatchObject({ invite: 'skipped', message });
    expect(result).not.toHaveProperty('invite_id');
  });

  it.each([
    ['missing', noResource, /not found/],
    ['of another Client', found({ ...contact, contact_client_id: '8' }), /does not belong/],
    ['archived', found({ ...contact, contact_archived_at: '2026-01-02 03:04:05' }), /archived/],
    ['without an address', found({ ...contact, contact_email: ' ' }), /no contact_email/],
    ['with a null address', found({ ...contact, contact_email: null }), /no contact_email/],
  ])('sends nothing for a Contact that is %s', async (_, read, error) => {
    const h = inviteHarness(read);
    await expect(h.call(invite, { client_id: 3, contact_id: 4 })).rejects.toThrow(error);
    expect(h.requests.map((r) => r.method)).toEqual(['GET']);
  });

  it('cancels an invite', async () => {
    const h = createHarness(portalInviteTools);
    await h.call('itflow_cancel_portal_invite', { invite_id: 12, client_id: 3 });
    expect(h.sent()).toEqual([
      ['POST', 'portal_invites/cancel.php', { invite_id: 12, client_id: 3 }],
    ]);
    expect(h.accepts('itflow_cancel_portal_invite', { invite_id: 12 })).toBe(false);
  });
});
