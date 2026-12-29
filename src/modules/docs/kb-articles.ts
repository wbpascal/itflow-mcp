import { z } from 'zod';
import type { ItflowClient, ItflowRecord } from '../../client.js';
import { defineTool, paginationSchema, toItflowFlag, type ToolDefinition } from '../../tooling.js';

const kbArticleIdSchema = z.number().int().min(1);
const titleSchema = z.string().trim().min(1).max(200);

const contentFields = {
  kb_article_summary: z
    .string()
    .max(255)
    .optional()
    .describe('One line on what the article helps with (up to 255 characters).'),
  kb_article_category_id: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Knowledge Base Category ID, from itflow_list_categories with kind "kb" (0 for none).'),
  kb_article_review_months: z
    .union([z.literal(0), z.literal(3), z.literal(6), z.literal(12), z.literal(24)])
    .optional()
    .describe('How often the article is reviewed, in months: 0 (never), 3, 6, 12, or 24.'),
  kb_article_markdown: z
    .string()
    .optional()
    .describe(
      'Article text in Markdown; makes it a Markdown article. Do not combine with kb_article_content.',
    ),
  kb_article_content: z
    .string()
    .optional()
    .describe(
      'Article text in HTML; makes it a rich text article. Do not combine with kb_article_markdown.',
    ),
};

interface ContentArgs {
  kb_article_title?: string;
  kb_article_summary?: string;
  kb_article_category_id?: number;
  kb_article_review_months?: number;
  kb_article_markdown?: string;
  kb_article_content?: string;
}

function contentBody(args: ContentArgs) {
  if (args.kb_article_markdown !== undefined && args.kb_article_content !== undefined) {
    throw new Error('Provide either kb_article_markdown or kb_article_content, not both.');
  }
  return {
    kb_article_title: args.kb_article_title,
    kb_article_summary: args.kb_article_summary,
    kb_article_category_id: args.kb_article_category_id,
    kb_article_review_months: args.kb_article_review_months,
    kb_article_markdown: args.kb_article_markdown,
    kb_article_content: args.kb_article_content,
  };
}

async function readArticle(client: ItflowClient, kbArticleId: number): Promise<ItflowRecord> {
  const { item } = await client.get(
    'kb_articles/read.php',
    { kb_article_id: kbArticleId },
    'Knowledge Base Article',
  );
  return item;
}

function isPublished(article: ItflowRecord): boolean {
  return Boolean(article.kb_article_published_at);
}

/**
 * Whether Clients or the public can read the article once it has this state. Anything
 * but "agents" counts as readable, so an unknown visibility is never let through.
 */
function isClientVisible(
  article: ItflowRecord,
  state: { published: boolean; archived: boolean },
): boolean {
  return state.published && !state.archived && article.kb_article_visibility !== 'agents';
}

export const kbArticleTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_kb_articles',
    title: 'List Knowledge Base Articles',
    description:
      'List or search ITFlow Knowledge Base Articles, most recently changed first. Every result includes the full article content, so use a small limit (such as 5 to 10).',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      q: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe('Words to search for in the title, summary, or text.'),
      category_id: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('Only articles in this Knowledge Base Category (0 for none).'),
      visibility: z
        .enum(['agents', 'clients', 'public'])
        .optional()
        .describe('Only articles with this visibility.'),
      published: z
        .boolean()
        .optional()
        .describe('True for published articles only, false for drafts only (omit for both).'),
      archived: z.boolean().optional().describe('True to include archived articles too.'),
      client_id: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("Only the articles this Client's portal shows."),
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('kb_articles/read.php', {
        q: args.q,
        category_id: args.category_id,
        visibility: args.visibility,
        published: toItflowFlag(args.published),
        archived: toItflowFlag(args.archived),
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_kb_article',
    title: 'Get Knowledge Base Article',
    description:
      'Fetch a single ITFlow Knowledge Base Article by kb_article_id, archived or not, with its full content. Also lists its earlier versions in kb_article_versions, without their text.',
    module: 'docs',
    tier: 'read',
    inputSchema: {
      kb_article_id: kbArticleIdSchema.describe('ID of the article to fetch.'),
    },
    handler: async (args, { client }) => ({ item: await readArticle(client, args.kb_article_id) }),
  }),

  defineTool({
    name: 'itflow_create_kb_article',
    title: 'Create Knowledge Base Article',
    description:
      'Write a new ITFlow Knowledge Base Article that only Agents can read, as a draft unless kb_article_published is true. Use itflow_publish_kb_article to make it readable by Clients or the public.',
    module: 'docs',
    tier: 'write',
    inputSchema: {
      kb_article_title: titleSchema.describe('Title (required, up to 200 characters).'),
      ...contentFields,
      kb_article_published: z
        .boolean()
        .optional()
        .describe('True to publish it for Agents, false or omitted for a draft.'),
    },
    handler: async (args, { client }) =>
      client.create('kb_articles/create.php', {
        ...contentBody(args),
        kb_article_visibility: 'agents',
        kb_article_published: toItflowFlag(args.kb_article_published),
      }),
  }),

  defineTool({
    name: 'itflow_update_kb_article',
    title: 'Update Knowledge Base Article',
    description:
      'Update an ITFlow Knowledge Base Article that is a draft or readable by Agents only, or turn any published article back into a draft (kb_article_published false). Provide at least one change; omitted fields keep their current values, and the previous text is kept as a version. Refused when Clients or the public could read the result: use itflow_publish_kb_article for that.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      kb_article_id: kbArticleIdSchema.describe('ID of the article to update.'),
      kb_article_title: titleSchema.optional().describe('Updated title (up to 200 characters).'),
      ...contentFields,
      kb_article_published: z
        .boolean()
        .optional()
        .describe('True to publish the article for Agents, false to make it a draft.'),
    },
    handler: async (args, { client }) => {
      const body = {
        ...contentBody(args),
        kb_article_published: toItflowFlag(args.kb_article_published),
      };
      if (Object.values(body).every((value) => value === undefined)) {
        throw new Error('Provide at least one field to change.');
      }

      const article = await readArticle(client, args.kb_article_id);
      if (
        isClientVisible(article, {
          published: args.kb_article_published ?? isPublished(article),
          archived: Boolean(article.kb_article_archived_at),
        })
      ) {
        throw new Error(
          `Nothing was changed: Clients or the public could read the result (kb_article_visibility is "${String(article.kb_article_visibility)}"). Use itflow_publish_kb_article, an External Action, instead.`,
        );
      }
      return client.mutate('kb_articles/update.php', {
        kb_article_id: args.kb_article_id,
        ...body,
      });
    },
  }),

  defineTool({
    name: 'itflow_publish_kb_article',
    title: 'Publish Knowledge Base Article',
    description:
      "External Action: Publish an ITFlow Knowledge Base Article to Clients or the public, or edit one they can already read. Visibility clients shows it in the portals of the chosen Clients and needs an audience; public shows it in every Client's portal, and also on the public help center when that is switched on. Omitted content and audience fields keep their current values. Changing from clients to public erases the stored audience.",
    module: 'docs',
    tier: 'external',
    idempotent: true,
    inputSchema: {
      kb_article_id: kbArticleIdSchema.describe('ID of the article to publish.'),
      kb_article_visibility: z
        .enum(['clients', 'public'])
        .describe('Who can read it: clients (the chosen audience) or public (everyone).'),
      kb_article_all_clients: z
        .boolean()
        .optional()
        .describe(
          'For clients: true to share with every Client. While true, the tag and Client lists have no effect; send false along with a list to narrow the audience.',
        ),
      kb_article_client_tag_ids: z
        .array(z.number().int().min(1))
        .optional()
        .describe('For clients: full list of Client tag IDs whose Clients can read it.'),
      kb_article_client_ids: z
        .array(z.number().int().min(1))
        .optional()
        .describe('For clients: full list of Client IDs that can read it.'),
      kb_article_title: titleSchema.optional().describe('Updated title (up to 200 characters).'),
      ...contentFields,
    },
    handler: async (args, { client }) => {
      if (
        args.kb_article_visibility === 'public' &&
        (args.kb_article_all_clients !== undefined ||
          args.kb_article_client_tag_ids !== undefined ||
          args.kb_article_client_ids !== undefined)
      ) {
        throw new Error(
          'kb_article_all_clients, kb_article_client_tag_ids, and kb_article_client_ids only apply to kb_article_visibility "clients".',
        );
      }
      return client.mutate('kb_articles/update.php', {
        kb_article_id: args.kb_article_id,
        ...contentBody(args),
        kb_article_visibility: args.kb_article_visibility,
        kb_article_all_clients: toItflowFlag(args.kb_article_all_clients),
        kb_article_client_tag_ids: args.kb_article_client_tag_ids,
        kb_article_client_ids: args.kb_article_client_ids,
        kb_article_published: 1,
      });
    },
  }),

  defineTool({
    name: 'itflow_archive_kb_article',
    title: 'Archive Knowledge Base Article',
    description:
      'Archive an ITFlow Knowledge Base Article, removing it from the Client portal and the public help center. Reversible via itflow_unarchive_kb_article, or itflow_unarchive_published_kb_article when it was published to Clients or the public.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      kb_article_id: kbArticleIdSchema.describe('ID of the article to archive.'),
    },
    handler: async (args, { client }) =>
      client.mutate('kb_articles/archive.php', { kb_article_id: args.kb_article_id }),
  }),

  defineTool({
    name: 'itflow_unarchive_kb_article',
    title: 'Unarchive Knowledge Base Article',
    description:
      'Restore an archived ITFlow Knowledge Base Article that is a draft or readable by Agents only. Refused when Clients or the public could read it again: use itflow_unarchive_published_kb_article for that.',
    module: 'docs',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      kb_article_id: kbArticleIdSchema.describe('ID of the archived article to restore.'),
    },
    handler: async (args, { client }) => {
      const article = await readArticle(client, args.kb_article_id);
      if (isClientVisible(article, { published: isPublished(article), archived: false })) {
        throw new Error(
          `Nothing was changed: Clients or the public could read the restored article (kb_article_visibility is "${String(article.kb_article_visibility)}"). Use itflow_unarchive_published_kb_article, an External Action, instead.`,
        );
      }
      return client.mutate('kb_articles/unarchive.php', { kb_article_id: args.kb_article_id });
    },
  }),

  defineTool({
    name: 'itflow_unarchive_published_kb_article',
    title: 'Unarchive Published Knowledge Base Article',
    description:
      'External Action: Restore an archived ITFlow Knowledge Base Article exactly as it was. If it was published to Clients or the public, they can read it again straight away.',
    module: 'docs',
    tier: 'external',
    idempotent: true,
    inputSchema: {
      kb_article_id: kbArticleIdSchema.describe('ID of the archived article to restore.'),
    },
    handler: async (args, { client }) =>
      client.mutate('kb_articles/unarchive.php', { kb_article_id: args.kb_article_id }),
  }),

  defineTool({
    name: 'itflow_delete_kb_article',
    title: 'Delete Knowledge Base Article',
    description:
      'Permanently delete an ITFlow Knowledge Base Article along with its versions, files, and reader feedback. Irreversible, and it does not need to be archived first.',
    module: 'docs',
    tier: 'destructive',
    inputSchema: {
      kb_article_id: kbArticleIdSchema.describe('ID of the article to delete.'),
    },
    handler: async (args, { client }) =>
      client.mutate('kb_articles/delete.php', { kb_article_id: args.kb_article_id }),
  }),
];
