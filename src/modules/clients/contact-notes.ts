import { z } from 'zod';
import {
  defineTool,
  optionalClientIdSchema,
  optionalWriteClientIdSchema,
  paginationSchema,
  type ToolDefinition,
} from '../../tooling.js';

const contactNoteIdSchema = z.number().int().min(1);

export const contactNoteTools: ToolDefinition[] = [
  defineTool({
    name: 'itflow_list_contact_notes',
    title: 'List Contact Notes',
    description:
      'List the notes kept on a specific ITFlow Contact, newest first. Includes archived notes, which have contact_note_archived_at set.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      contact_id: z.number().int().min(1).describe('ID of the Contact whose notes to list.'),
      client_id: optionalClientIdSchema,
      ...paginationSchema,
    },
    handler: async (args, { client }) =>
      client.list('contact_notes/read.php', {
        contact_id: args.contact_id,
        client_id: args.client_id,
        limit: args.limit,
        offset: args.offset,
      }),
  }),

  defineTool({
    name: 'itflow_get_contact_note',
    title: 'Get Contact Note',
    description: 'Fetch a single ITFlow Contact note (active or archived) by contact_note_id.',
    module: 'clients',
    tier: 'read',
    inputSchema: {
      contact_note_id: contactNoteIdSchema.describe('ID of the Contact note to fetch.'),
      client_id: optionalClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.get(
        'contact_notes/read.php',
        { contact_note_id: args.contact_note_id, client_id: args.client_id },
        'Contact note',
      ),
  }),

  defineTool({
    name: 'itflow_create_contact_note',
    title: 'Create Contact Note',
    description:
      'Record a note on an ITFlow Contact, authored by the API Key Agent. Notes cannot be edited afterwards, only archived and then deleted.',
    module: 'clients',
    tier: 'write',
    inputSchema: {
      contact_id: z.number().int().min(1).describe('ID of the Contact to add the note to.'),
      client_id: optionalWriteClientIdSchema,
      contact_note_type: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .describe(
          'Note type: the name of an active contact_note_type Category, in any case (ITFlow ships with Call, Email, Meeting, In Person, and Note). An unknown type is refused with the list of valid ones.',
        ),
      contact_note: z
        .string()
        .trim()
        .min(1)
        .describe('Text of the note (plain text; ITFlow strips HTML tags).'),
    },
    handler: async (args, { client }) =>
      client.create('contact_notes/create.php', {
        contact_id: args.contact_id,
        client_id: args.client_id,
        contact_note_type: args.contact_note_type,
        contact_note: args.contact_note,
      }),
  }),

  defineTool({
    name: 'itflow_archive_contact_note',
    title: 'Archive Contact Note',
    description:
      'Archive an active ITFlow Contact note (reversible via itflow_unarchive_contact_note).',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contact_note_id: contactNoteIdSchema.describe('ID of the Contact note to archive.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contact_notes/archive.php', {
        contact_note_id: args.contact_note_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_unarchive_contact_note',
    title: 'Unarchive Contact Note',
    description: 'Restore an archived ITFlow Contact note.',
    module: 'clients',
    tier: 'write',
    idempotent: true,
    inputSchema: {
      contact_note_id: contactNoteIdSchema.describe('ID of the Contact note to restore.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contact_notes/unarchive.php', {
        contact_note_id: args.contact_note_id,
        client_id: args.client_id,
      }),
  }),

  defineTool({
    name: 'itflow_delete_contact_note',
    title: 'Delete Contact Note',
    description:
      'Permanently delete an archived ITFlow Contact note. Irreversible; ITFlow requires the note to be archived first.',
    module: 'clients',
    tier: 'destructive',
    inputSchema: {
      contact_note_id: contactNoteIdSchema.describe('ID of the archived Contact note to delete.'),
      client_id: optionalWriteClientIdSchema,
    },
    handler: async (args, { client }) =>
      client.mutate('contact_notes/delete.php', {
        contact_note_id: args.contact_note_id,
        client_id: args.client_id,
      }),
  }),
];
