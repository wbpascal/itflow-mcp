import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FILE_READ_EXTENSIONS } from '../../src/config.js';
import { fileContentTools } from '../../src/modules/docs/file-content.js';
import { makePdf } from '../helpers/make-pdf.js';
import type { MockResponseSpec } from '../helpers/mock-fetch.js';
import { createHarness, created, found, noResource, tiersOf } from '../helpers/module-harness.js';

const read = 'itflow_read_file_content';
const upload = 'itflow_upload_text_file';

function fileHarness(
  record: Record<string, unknown>,
  download: MockResponseSpec = { file: 'hello' },
  extensions: readonly string[] = DEFAULT_FILE_READ_EXTENSIONS,
) {
  const file = { file_id: '8', file_name: 'notes.txt', file_ext: 'txt', file_size: '5', ...record };
  return createHarness(
    fileContentTools,
    (req) => (req.parsedUrl.pathname.endsWith('read.php') ? found(file) : download),
    extensions,
  );
}

const pdfHarness = (file: Uint8Array) =>
  fileHarness({ file_name: 'report.pdf', file_ext: 'pdf', file_size: file.byteLength }, { file });

afterEach(() => vi.restoreAllMocks());

describe('itflow_read_file_content', () => {
  it('has the expected tiers', () => {
    expect(tiersOf(fileContentTools)).toEqual({ [read]: 'read', [upload]: 'write' });
  });

  it('returns the text and details of a file', async () => {
    const h = fileHarness({}, { file: 'Grüße, 世界' });
    expect(await h.call(read, { file_id: 8, client_id: 3 })).toEqual({
      file_id: 8,
      file_name: 'notes.txt',
      file_ext: 'txt',
      file_size: Buffer.byteLength('Grüße, 世界'),
      text: 'Grüße, 世界',
    });
    expect(h.sent()).toEqual([
      ['GET', 'files/read.php', { file_id: '8', client_id: '3' }],
      ['GET', 'files/download.php', { file_id: '8', client_id: '3' }],
    ]);
    expect(h.requests[1]!.headers['x-api-key']).toBe('k');
  });

  it('judges a file by file_ext, not its name, and never downloads a disallowed one', async () => {
    const renamed = fileHarness({ file_name: 'router.txt', file_ext: 'cfg' });
    await expect(renamed.call(read, { file_id: 8 })).rejects.toThrow(
      /"cfg".*txt, md, markdown, csv, json, pdf.*person running the server.*ITFLOW_FILE_READ_EXTENSIONS/,
    );
    expect(renamed.requests).toHaveLength(1);

    const allowed = fileHarness({ file_name: 'notes.cfg', file_ext: 'TXT' });
    expect(await allowed.call(read, { file_id: 8 })).toMatchObject({ text: 'hello' });
    const configured = fileHarness({ file_ext: 'cfg' }, { file: 'hello' }, ['cfg']);
    expect(await configured.call(read, { file_id: 8 })).toMatchObject({ text: 'hello' });
  });

  it('never downloads an oversized file', async () => {
    const text = fileHarness({ file_size: 100 * 1024 + 1 });
    await expect(text.call(read, { file_id: 8 })).rejects.toThrow(/limit is 100 KB/);
    const pdf = fileHarness({ file_ext: 'pdf', file_size: 10 * 1024 * 1024 + 1 });
    await expect(pdf.call(read, { file_id: 8 })).rejects.toThrow(/limit is 10 MB/);
    expect([...text.requests, ...pdf.requests]).toHaveLength(2);

    const exact = fileHarness({ file_size: 100 * 1024 }, { file: 'x'.repeat(100 * 1024) });
    expect(await exact.call(read, { file_id: 8 })).toMatchObject({ file_size: 100 * 1024 });
  });

  it('stops reading a response that is larger than its recorded size', async () => {
    let sent = 0;
    let cancelled = false;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(16 * 1024).fill(97));
      },
      cancel() {
        cancelled = true;
      },
    });
    const h = fileHarness({}, { file: endless });
    await expect(h.call(read, { file_id: 8 })).rejects.toMatchObject({ code: 'too_large' });
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(12);
  });

  it('refuses content that is not text', async () => {
    for (const bytes of [[0xff, 0xfe, 0x41], [0x41, 0x00, 0x42], [0x47, 0xfc, 0x6e]]) {
      const h = fileHarness({}, { file: new Uint8Array(bytes) });
      await expect(h.call(read, { file_id: 8 })).rejects.toThrow(/not readable text/);
    }
  });

  it('refuses page inputs on other files and invalid ranges without downloading', async () => {
    const h = fileHarness({});
    await expect(h.call(read, { file_id: 8, first_page: 1 })).rejects.toThrow(/only apply to PDFs/);
    await expect(h.call(read, { file_id: 8, first_page: 3, last_page: 2 })).rejects.toThrow(/after/);
    expect(h.accepts(read, { file_id: 8, first_page: 0 })).toBe(false);
    expect(h.sent().map(([, path]) => path)).toEqual(['files/read.php']);
  });

  it('turns failures of either endpoint into errors', async () => {
    const gone = fileHarness({}, {
      status: 404,
      body: { success: 'False', message: "No file with that file_id that the key's user can see." },
    });
    await expect(gone.call(read, { file_id: 8 })).rejects.toMatchObject({
      name: 'ItflowApiError',
      code: 'http',
      status: 404,
      itflowMessage: "No file with that file_id that the key's user can see.",
    });

    // A 200 that is not a file must never be returned as its content.
    const json = fileHarness({}, { body: { success: 'False', message: 'Nope' } });
    await expect(json.call(read, { file_id: 8 })).rejects.toMatchObject({ code: 'api', message: 'Nope' });
    const html = fileHarness({}, { rawText: '<html>Sign in</html>' });
    await expect(html.call(read, { file_id: 8 })).rejects.toMatchObject({ code: 'parse' });

    const missing = createHarness(fileContentTools, () => noResource, ['txt']);
    await expect(missing.call(read, { file_id: 8 })).rejects.toThrow(/File not found/);
    expect(missing.requests).toHaveLength(1);
  });

  describe('for PDFs', () => {
    it('returns the text of all pages or a range, without logging', async () => {
      const logs = (['log', 'info', 'warn'] as const).map((m) => vi.spyOn(console, m));
      const h = pdfHarness(makePdf(['Page one', 'Page two', 'Page three']));
      expect(await h.call(read, { file_id: 8 })).toMatchObject({
        file_name: 'report.pdf',
        file_ext: 'pdf',
        total_pages: 3,
        first_page: 1,
        last_page: 3,
        text: 'Page one\n\nPage two\n\nPage three',
      });
      expect(await h.call(read, { file_id: 8, first_page: 2 })).toMatchObject({
        total_pages: 3,
        first_page: 2,
        last_page: 3,
        text: 'Page two\n\nPage three',
      });
      expect(await h.call(read, { file_id: 8, last_page: 1 })).toMatchObject({ text: 'Page one' });
      await expect(h.call(read, { file_id: 8, last_page: 4 })).rejects.toThrow(/has 3 page/);
      await expect(h.call(read, { file_id: 8, first_page: 4 })).rejects.toThrow(/has 3 page/);
      for (const log of logs) expect(log).not.toHaveBeenCalled();
    });

    it('refuses too much text and suggests a page range', async () => {
      const h = pdfHarness(makePdf(['a'.repeat(60 * 1024), 'b'.repeat(60 * 1024)]));
      await expect(h.call(read, { file_id: 8 })).rejects.toThrow(/100 KB.*first_page.*2 page/);
      const one = await h.call(read, { file_id: 8, first_page: 2, last_page: 2 });
      expect((one.text as string).replace(/\s/g, '')).toBe('b'.repeat(60 * 1024));
    });

    it('says when some or all pages have no text', async () => {
      const scan = await pdfHarness(makePdf(['', ''])).call(read, { file_id: 8 });
      expect(scan).toMatchObject({ text: '', message: expect.stringMatching(/No text.*scans/) });
      const mixed = await pdfHarness(makePdf(['Hi', ''])).call(read, { file_id: 8 });
      expect(mixed).toMatchObject({ text: 'Hi', message: expect.stringMatching(/page\(s\) 2/) });
    });

    it('reports damaged and password-protected PDFs, without logging', async () => {
      const logs = (['log', 'info', 'warn'] as const).map((m) => vi.spyOn(console, m));
      const damaged = pdfHarness(makePdf(['Hi']).subarray(0, 200));
      await expect(damaged.call(read, { file_id: 8 })).rejects.toThrow(/may be damaged/);
      const locked = pdfHarness(makePdf(['Hi'], { encrypted: true }));
      await expect(locked.call(read, { file_id: 8 })).rejects.toThrow(/password-protected/);
      for (const log of logs) expect(log).not.toHaveBeenCalled();
    });
  });
});

describe('itflow_upload_text_file', () => {
  it('encodes the text and sends folder 0 and links', async () => {
    const h = createHarness(fileContentTools, () => created());
    const content = 'Grüße, 世界\n';
    expect(
      await h.call(upload, { client_id: 3, file_name: 'Notes.MD', content, folder_id: 0, asset_id: 5 }),
    ).toEqual({ insert_id: 7 });
    expect(h.sent()).toEqual([
      [
        'POST',
        'files/create.php',
        {
          client_id: 3,
          file_name: 'Notes.MD',
          file_data: Buffer.from(content).toString('base64'),
          folder_id: 0,
          asset_id: 5,
        },
      ],
    ]);
  });

  it('accepts only its fixed extensions, whatever can be read', async () => {
    const h = createHarness(fileContentTools, () => created(), ['ps1', 'pdf']);
    for (const name of ['a.txt', 'a.md', 'a.markdown', 'a.csv', 'a.json', 'a.cfg']) {
      await h.call(upload, { client_id: 3, file_name: name, content: 'x' });
    }
    expect(h.requests).toHaveLength(6);
    for (const name of ['a.ps1', 'a.bat', 'a.pdf', 'a.txt.ps1', 'txt', 'a.']) {
      await expect(h.call(upload, { client_id: 3, file_name: name, content: 'x' })).rejects.toThrow(
        /must end in/,
      );
    }
    expect(h.requests).toHaveLength(6);
    expect(h.accepts(upload, { client_id: 3, file_name: '../a.txt', content: 'x' })).toBe(false);
    expect(h.accepts(upload, { client_id: 3, file_name: 'a.txt', content: '' })).toBe(false);
  });

  it('measures the size limit in UTF-8 bytes', async () => {
    const h = createHarness(fileContentTools, () => created());
    const args = { client_id: 3, file_name: 'a.txt' };
    await h.call(upload, { ...args, content: 'ü'.repeat(50 * 1024) });
    await expect(h.call(upload, { ...args, content: 'ü'.repeat(50 * 1024) + 'x' })).rejects.toThrow(
      /limit is 100 KB/,
    );
    expect(h.requests).toHaveLength(1);
    expect(fileContentTools.find((t) => t.name === upload)!.idempotent).toBeUndefined();
  });
});
