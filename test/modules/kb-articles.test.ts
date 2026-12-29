import { describe, expect, it } from 'vitest';
import { docsModuleTools } from '../../src/modules/docs/index.js';
import { kbArticleTools } from '../../src/modules/docs/kb-articles.js';
import { createHarness, created, found, noResource, tiersOf } from '../helpers/module-harness.js';

const PUBLISHED = '2026-05-01 10:00:00';

/** Answers reads with an article in this state, and every write with success. */
function articleHarness(state: Record<string, unknown>) {
  const article = {
    kb_article_id: 4,
    kb_article_visibility: 'agents',
    kb_article_published_at: null,
    kb_article_archived_at: null,
    ...state,
  };
  return createHarness(kbArticleTools, (req) =>
    req.method === 'GET' ? found(article) : { body: { success: 'True', count: 1 } },
  );
}

const writes = (h: ReturnType<typeof createHarness>) => h.sent().filter(([method]) => method === 'POST');

describe('knowledge base article tools', () => {
  it('registers nine docs tools with their tiers', () => {
    expect(docsModuleTools).toEqual(expect.arrayContaining(kbArticleTools));
    expect(tiersOf(kbArticleTools)).toEqual({
      itflow_list_kb_articles: 'read',
      itflow_get_kb_article: 'read',
      itflow_create_kb_article: 'write',
      itflow_update_kb_article: 'write',
      itflow_archive_kb_article: 'write',
      itflow_unarchive_kb_article: 'write',
      itflow_publish_kb_article: 'external',
      itflow_unarchive_published_kb_article: 'external',
      itflow_delete_kb_article: 'destructive',
    });
    for (const tool of kbArticleTools) {
      expect(tool.description.startsWith('External Action:')).toBe(tool.tier === 'external');
    }
  });

  it('lists with filters, sending published: false, and gets one article', async () => {
    const h = createHarness(kbArticleTools, () => found({ kb_article_id: 4 }));
    await h.call('itflow_list_kb_articles', {
      q: 'vpn',
      category_id: 0,
      visibility: 'clients',
      published: false,
      archived: true,
      client_id: 3,
      limit: 5,
    });
    await h.call('itflow_get_kb_article', { kb_article_id: 4 });
    expect(h.sent()).toEqual([
      [
        'GET',
        'kb_articles/read.php',
        {
          q: 'vpn',
          category_id: '0',
          visibility: 'clients',
          published: '0',
          archived: '1',
          client_id: '3',
          limit: '5',
          offset: '0',
        },
      ],
      ['GET', 'kb_articles/read.php', { kb_article_id: '4' }],
    ]);
    expect(h.accepts('itflow_list_kb_articles', { client_id: 0 })).toBe(false);
  });

  it('always creates for Agents only', async () => {
    const h = createHarness(kbArticleTools, () => created());
    await h.call('itflow_create_kb_article', { kb_article_title: 'VPN', kb_article_visibility: 'public' });
    await h.call('itflow_create_kb_article', {
      kb_article_title: 'VPN',
      kb_article_markdown: '# Hi',
      kb_article_review_months: 0,
      kb_article_published: true,
    });
    expect(h.sent()).toEqual([
      ['POST', 'kb_articles/create.php', { kb_article_title: 'VPN', kb_article_visibility: 'agents' }],
      [
        'POST',
        'kb_articles/create.php',
        {
          kb_article_title: 'VPN',
          kb_article_markdown: '# Hi',
          kb_article_review_months: 0,
          kb_article_visibility: 'agents',
          kb_article_published: 1,
        },
      ],
    ]);
    expect(h.accepts('itflow_create_kb_article', { kb_article_title: 'V', kb_article_review_months: 5 })).toBe(false);
    expect(h.accepts('itflow_create_kb_article', { kb_article_title: 'V'.repeat(201) })).toBe(false);
  });

  it('rejects both content fields on create, update, and publish without a request', async () => {
    const h = articleHarness({});
    const both = { kb_article_markdown: 'a', kb_article_content: '<p>a</p>' };
    for (const [name, args] of [
      ['itflow_create_kb_article', { kb_article_title: 'V' }],
      ['itflow_update_kb_article', { kb_article_id: 4 }],
      ['itflow_publish_kb_article', { kb_article_id: 4, kb_article_visibility: 'public' }],
    ] as const) {
      await expect(h.call(name, { ...args, ...both })).rejects.toThrow(/not both/);
    }
    expect(h.requests).toHaveLength(0);
  });

  describe.each(['clients', 'public'])('with visibility %s', (visibility) => {
    const live = { kb_article_visibility: visibility, kb_article_published_at: PUBLISHED };

    it('refuses Tier 1 edits and publishing when the result would be readable', async () => {
      const h = articleHarness(live);
      await expect(
        h.call('itflow_update_kb_article', { kb_article_id: 4, kb_article_title: 'New' }),
      ).rejects.toThrow(/itflow_publish_kb_article/);
      const draft = articleHarness({ kb_article_visibility: visibility });
      await expect(
        draft.call('itflow_update_kb_article', { kb_article_id: 4, kb_article_published: true }),
      ).rejects.toThrow(/itflow_publish_kb_article/);
      expect([...writes(h), ...writes(draft)]).toEqual([]);
    });

    it('allows Tier 1 unpublishing and draft edits', async () => {
      const h = articleHarness(live);
      await h.call('itflow_update_kb_article', { kb_article_id: 4, kb_article_published: false, kb_article_title: 'New' });
      expect(writes(h)).toEqual([
        ['POST', 'kb_articles/update.php', { kb_article_id: 4, kb_article_title: 'New', kb_article_published: 0 }],
      ]);
      const draft = articleHarness({ kb_article_visibility: visibility });
      await draft.call('itflow_update_kb_article', { kb_article_id: 4, kb_article_summary: '' });
      expect(writes(draft)).toEqual([
        ['POST', 'kb_articles/update.php', { kb_article_id: 4, kb_article_summary: '' }],
      ]);
    });

    it('refuses a Tier 1 unarchive of a published article but allows a draft', async () => {
      const h = articleHarness({ ...live, kb_article_archived_at: PUBLISHED });
      await expect(h.call('itflow_unarchive_kb_article', { kb_article_id: 4 })).rejects.toThrow(
        /itflow_unarchive_published_kb_article/,
      );
      expect(writes(h)).toEqual([]);
      const draft = articleHarness({ kb_article_visibility: visibility, kb_article_archived_at: PUBLISHED });
      await draft.call('itflow_unarchive_kb_article', { kb_article_id: 4 });
      expect(writes(draft)).toEqual([['POST', 'kb_articles/unarchive.php', { kb_article_id: 4 }]]);
    });
  });

  it('updates and unarchives published Agents-only articles, never sending visibility', async () => {
    const h = articleHarness({ kb_article_published_at: PUBLISHED });
    await h.call('itflow_update_kb_article', {
      kb_article_id: 4,
      kb_article_content: '<p>x</p>',
      kb_article_published: true,
      kb_article_visibility: 'public',
      kb_article_all_clients: true,
    });
    await h.call('itflow_unarchive_kb_article', { kb_article_id: 4 });
    expect(writes(h)).toEqual([
      ['POST', 'kb_articles/update.php', { kb_article_id: 4, kb_article_content: '<p>x</p>', kb_article_published: 1 }],
      ['POST', 'kb_articles/unarchive.php', { kb_article_id: 4 }],
    ]);
  });

  it('writes nothing for an empty update or when the read fails', async () => {
    const h = articleHarness({});
    await expect(h.call('itflow_update_kb_article', { kb_article_id: 4 })).rejects.toThrow(/at least one/);
    expect(h.requests).toHaveLength(0);

    const missing = createHarness(kbArticleTools, () => noResource);
    await expect(
      missing.call('itflow_update_kb_article', { kb_article_id: 4, kb_article_title: 'N' }),
    ).rejects.toThrow(/not found/);
    await expect(missing.call('itflow_unarchive_kb_article', { kb_article_id: 4 })).rejects.toThrow(/not found/);
    expect(writes(missing)).toEqual([]);
  });

  it('publishes with kb_article_published: 1 and an audience only for clients', async () => {
    const h = createHarness(kbArticleTools);
    const name = 'itflow_publish_kb_article';
    await h.call(name, { kb_article_id: 4, kb_article_visibility: 'public', kb_article_title: 'New' });
    await h.call(name, {
      kb_article_id: 4,
      kb_article_visibility: 'clients',
      kb_article_all_clients: false,
      kb_article_client_tag_ids: [],
      kb_article_client_ids: [3],
    });
    expect(h.sent()).toEqual([
      [
        'POST',
        'kb_articles/update.php',
        { kb_article_id: 4, kb_article_title: 'New', kb_article_visibility: 'public', kb_article_published: 1 },
      ],
      [
        'POST',
        'kb_articles/update.php',
        {
          kb_article_id: 4,
          kb_article_visibility: 'clients',
          kb_article_all_clients: 0,
          kb_article_client_tag_ids: [],
          kb_article_client_ids: [3],
          kb_article_published: 1,
        },
      ],
    ]);
    for (const audience of [
      { kb_article_all_clients: true },
      { kb_article_client_tag_ids: [1] },
      { kb_article_client_ids: [3] },
    ]) {
      await expect(
        h.call(name, { kb_article_id: 4, kb_article_visibility: 'public', ...audience }),
      ).rejects.toThrow(/only apply/);
    }
    expect(h.requests).toHaveLength(2);
    expect(h.accepts(name, { kb_article_id: 4, kb_article_visibility: 'agents' })).toBe(false);
  });

  it('routes archive, unarchive of published articles, and delete without reading first', async () => {
    const h = createHarness(kbArticleTools);
    await h.call('itflow_archive_kb_article', { kb_article_id: 4 });
    await h.call('itflow_unarchive_published_kb_article', { kb_article_id: 4 });
    await h.call('itflow_delete_kb_article', { kb_article_id: 4 });
    expect(h.sent()).toEqual([
      ['POST', 'kb_articles/archive.php', { kb_article_id: 4 }],
      ['POST', 'kb_articles/unarchive.php', { kb_article_id: 4 }],
      ['POST', 'kb_articles/delete.php', { kb_article_id: 4 }],
    ]);
  });

  it('passes on the message when the Knowledge Base is switched off', async () => {
    const h = createHarness(kbArticleTools, () => ({
      status: 403,
      body: { success: 'False', message: 'The Knowledge Base is switched off.' },
    }));
    await expect(h.call('itflow_list_kb_articles', {})).rejects.toThrow(/switched off/);
  });
});
