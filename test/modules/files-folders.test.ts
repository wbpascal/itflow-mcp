import { describe, expect, it } from 'vitest';
import { fileTools } from '../../src/modules/docs/files.js';
import { folderTools } from '../../src/modules/docs/folders.js';
import { docsModuleTools } from '../../src/modules/docs/index.js';
import { createHarness, created, found, tiersOf } from '../helpers/module-harness.js';

const tools = [...fileTools, ...folderTools];

describe('file and folder tools', () => {
  it('registers eleven docs tools with their tiers', () => {
    expect(docsModuleTools).toEqual(expect.arrayContaining(tools));
    expect(tiersOf(tools)).toEqual({
      itflow_list_files: 'read',
      itflow_get_file: 'read',
      itflow_update_file: 'write',
      itflow_archive_file: 'write',
      itflow_unarchive_file: 'write',
      itflow_delete_file: 'destructive',
      itflow_list_folders: 'read',
      itflow_get_folder: 'read',
      itflow_create_folder: 'write',
      itflow_update_folder: 'write',
      itflow_delete_folder: 'destructive',
    });
  });

  it('reads files and folders, sending folder_id 0', async () => {
    const h = createHarness(tools, () => found({ file_id: 1 }));
    await h.call('itflow_list_files', { client_id: 3, folder_id: 0, limit: 5, offset: 10 });
    await h.call('itflow_get_file', { file_id: 8 });
    await h.call('itflow_list_folders', { client_id: 3, limit: 5 });
    await h.call('itflow_get_folder', { folder_id: 2, client_id: 3 });
    expect(h.sent()).toEqual([
      ['GET', 'files/read.php', { client_id: '3', folder_id: '0', limit: '5', offset: '10' }],
      ['GET', 'files/read.php', { file_id: '8' }],
      ['GET', 'folders/read.php', { client_id: '3', limit: '5', offset: '0' }],
      ['GET', 'folders/read.php', { folder_id: '2', client_id: '3' }],
    ]);
  });

  it('updates files, sending empty and zero values, and routes their lifecycle', async () => {
    const h = createHarness(tools);
    await h.call('itflow_update_file', { file_id: 8, file_description: '', folder_id: 0 });
    await h.call('itflow_update_file', { file_id: 8, client_id: 3, file_name: 'a.cfg' });
    await h.call('itflow_archive_file', { file_id: 8 });
    await h.call('itflow_unarchive_file', { file_id: 8, client_id: 3 });
    await h.call('itflow_delete_file', { file_id: 8 });
    expect(h.sent()).toEqual([
      ['POST', 'files/update.php', { file_id: 8, file_description: '', folder_id: 0 }],
      ['POST', 'files/update.php', { file_id: 8, client_id: 3, file_name: 'a.cfg' }],
      ['POST', 'files/archive.php', { file_id: 8 }],
      ['POST', 'files/unarchive.php', { file_id: 8, client_id: 3 }],
      ['POST', 'files/delete.php', { file_id: 8 }],
    ]);
    expect(h.accepts('itflow_update_file', { file_id: 8, file_name: 'x'.repeat(201) })).toBe(false);
    expect(h.accepts('itflow_update_file', { file_id: 8, file_name: ' ' })).toBe(false);
    expect(h.accepts('itflow_update_file', { file_id: 8, file_description: 'x'.repeat(251) })).toBe(false);
  });

  it('creates, updates, and deletes folders, sending parent_folder 0', async () => {
    const h = createHarness(tools, () => created());
    await h.call('itflow_create_folder', { client_id: 3, folder_name: 'Backups', parent_folder: 0 });
    await h.call('itflow_update_folder', { folder_id: 2, parent_folder: 0 });
    await h.call('itflow_update_folder', { folder_id: 2, client_id: 3, folder_name: 'Old' });
    await h.call('itflow_delete_folder', { folder_id: 2 });
    expect(h.sent()).toEqual([
      ['POST', 'folders/create.php', { client_id: 3, folder_name: 'Backups', parent_folder: 0 }],
      ['POST', 'folders/update.php', { folder_id: 2, parent_folder: 0 }],
      ['POST', 'folders/update.php', { folder_id: 2, client_id: 3, folder_name: 'Old' }],
      ['POST', 'folders/delete.php', { folder_id: 2 }],
    ]);
    expect(h.accepts('itflow_create_folder', { folder_name: 'Backups' })).toBe(false);
  });

  it('rejects updates with nothing to change without a request', async () => {
    const h = createHarness(tools);
    await expect(h.call('itflow_update_file', { file_id: 8, client_id: 3 })).rejects.toThrow(/at least one/);
    await expect(h.call('itflow_update_folder', { folder_id: 2 })).rejects.toThrow(/at least one/);
    expect(h.requests).toHaveLength(0);
  });
});
