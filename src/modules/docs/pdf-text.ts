export interface PdfTextOptions {
  firstPage?: number;
  lastPage?: number;
  maxTextBytes: number;
}

export interface PdfText {
  [key: string]: unknown;
  total_pages: number;
  first_page: number;
  last_page: number;
  text: string;
  /** Set when some or all of the returned pages have no text. */
  message?: string;
}

function toPdfError(error: unknown): Error {
  const name = error instanceof Error ? error.name : '';
  if (name === 'PasswordException') {
    return new Error('This PDF is password-protected and cannot be read.', { cause: error });
  }
  const detail = error instanceof Error ? error.message : String(error);
  return new Error(`This PDF cannot be read; it may be damaged (${detail})`, { cause: error });
}

export async function extractPdfText(data: Uint8Array, options: PdfTextOptions): Promise<PdfText> {
  // Loaded on first use, because PDF.js is large and most sessions never read a PDF.
  const { extractText, getDocumentProxy } = await import('unpdf');

  // verbosity 0: PDF.js must not log, since stdout carries the MCP protocol.
  const pdf = await getDocumentProxy(data, { verbosity: 0 }).catch((error: unknown) => {
    throw toPdfError(error);
  });

  try {
    const totalPages = pdf.numPages;
    const firstPage = options.firstPage ?? 1;
    const lastPage = options.lastPage ?? totalPages;
    if (firstPage > totalPages || lastPage > totalPages) {
      throw new Error(`Page range ${firstPage} to ${lastPage} is invalid: this PDF has ${totalPages} page(s).`);
    }

    const pages: string[] = [];
    const emptyPages: number[] = [];
    let textBytes = 0;
    for (let page = firstPage; page <= lastPage; page += 1) {
      const { text } = await extractText(pdf, { pages: [page] }).catch((error: unknown) => {
        throw toPdfError(error);
      });
      const pageText = (text[0] ?? '').trim();
      if (pageText === '') {
        emptyPages.push(page);
        continue;
      }
      // Counts the blank line that joins it to the page before.
      textBytes += Buffer.byteLength(pageText, 'utf8') + (pages.length > 0 ? 2 : 0);
      if (textBytes > options.maxTextBytes) {
        throw new Error(
          `Pages ${firstPage} to ${lastPage} have more than ${options.maxTextBytes / 1024} KB of text. Read fewer pages at a time with first_page and last_page; this PDF has ${totalPages} page(s), and the limit was reached on page ${page}.`,
        );
      }
      pages.push(pageText);
    }

    const result: PdfText = {
      total_pages: totalPages,
      first_page: firstPage,
      last_page: lastPage,
      text: pages.join('\n\n'),
    };
    if (pages.length === 0) {
      result.message =
        'No text was found on these pages. They may be scans or images, which cannot be read.';
    } else if (emptyPages.length > 0) {
      result.message = `No text was found on page(s) ${emptyPages.join(', ')}. They may be blank, or scans or images, which cannot be read.`;
    }
    return result;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
