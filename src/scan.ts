import type { ItflowClient, ItflowRecord, ListResult, QueryParams } from './client.js';

/** Records per request, and the step in which the last page is searched for. */
const PAGE_SIZE = 200;

/** The most records one filtered call reads, not counting those read to find the end. */
const MAX_SCANNED_RECORDS = 2000;

/** Tells the assistant, in a tool description, what a filtered list may leave unsearched. */
export function describeScan(records: string, searchedFirst: 'newest' | 'oldest'): string {
  const unsearched = searchedFirst === 'newest' ? 'older' : 'newer';
  return `limit and offset count matching ${records}. Filters other than client_id search at most the ${searchedFirst} ${MAX_SCANNED_RECORDS.toLocaleString('en-US')} ${records}: if scan_complete is false, ${unsearched} ones were not searched and a higher offset will not reach them, so pass client_id to narrow the search.`;
}

interface ScanOptions {
  /** Filters the endpoint supports itself, such as client_id. */
  query?: QueryParams;
  /** Filter ITFlow cannot apply. Leave it out to list every record. */
  matches?: (record: ItflowRecord) => boolean;
  limit?: number;
  offset?: number;
}

interface NewestFirstOptions extends ScanOptions {
  /** Column with the record ID, such as "ticket_id". */
  idField: string;
}

/**
 * Lists records newest first from an endpoint that only sorts by ID ascending and reports no
 * total (ADR-0004). The endpoint has to respect limit and offset.
 *
 * With `matches`, limit and offset count matches, and the result has `scan_complete`: false
 * when the scan stopped at MAX_SCANNED_RECORDS without filling the requested page.
 */
export async function listNewestFirst(
  client: ItflowClient,
  endpointPath: string,
  { idField, query, matches, limit = 50, offset = 0 }: NewestFirstOptions,
): Promise<ListResult> {
  const read = async (start: number, size: number) =>
    (await client.list(endpointPath, { ...query, limit: size, offset: start })).items;

  const lastPage = await readLastPage(read);
  let records = lastPage.records;
  /** Records older than those read so far. They are at offsets 0 to unread - 1. */
  let unread = lastPage.start;
  let scanned = records.length;
  let skip = offset;

  if (!matches && offset >= records.length) {
    // Every record counts, so the skipped ones do not have to be read.
    unread = Math.max(0, unread + records.length - offset);
    records = [];
    skip = 0;
  }

  const wanted = skip + limit;
  const seen = new Set<string>();
  const results: ItflowRecord[] = [];
  let capped = false;

  for (;;) {
    for (const record of records.reverse()) {
      // A Delete during the scan moves later records to lower offsets, where they are read again.
      const id = String(record[idField]);
      if (!seen.has(id)) {
        seen.add(id);
        if (!matches || matches(record)) results.push(record);
      }
    }
    if (results.length >= wanted || unread === 0) break;

    const allowed = matches ? MAX_SCANNED_RECORDS - scanned : wanted - results.length;
    if (allowed === 0) {
      capped = true;
      break;
    }
    const size = Math.min(PAGE_SIZE, unread, allowed);
    unread -= size;
    scanned += size;
    records = await read(unread, size);
  }

  const items = results.slice(skip, wanted);
  return {
    count: items.length,
    limit,
    offset,
    has_more: results.length > wanted || unread > 0,
    ...(matches ? { scan_complete: !capped } : {}),
    items,
  };
}

/**
 * Lists records in ITFlow's own order, oldest first, with a filter ITFlow cannot apply (ADR-0004).
 * Limit, offset, `matches` and `scan_complete` work as in listNewestFirst.
 */
export async function listOldestFirst(
  client: ItflowClient,
  endpointPath: string,
  { query, matches, limit = 50, offset = 0 }: ScanOptions,
): Promise<ListResult> {
  if (!matches) return client.list(endpointPath, { ...query, limit, offset });

  const read = async (start: number, size: number) =>
    (await client.list(endpointPath, { ...query, limit: size, offset: start })).items;

  const wanted = offset + limit;
  const results: ItflowRecord[] = [];
  let scanned = 0;
  let unread = true;

  while (unread && results.length < wanted && scanned < MAX_SCANNED_RECORDS) {
    const size = Math.min(PAGE_SIZE, MAX_SCANNED_RECORDS - scanned);
    const records = await read(scanned, size);
    results.push(...records.filter(matches));
    scanned += records.length;
    unread = records.length === size;
  }

  if (unread && results.length <= wanted) {
    // The records may end exactly where the scan stopped.
    unread = (await read(scanned, 1)).length > 0;
  }
  const capped = unread && results.length < wanted;

  const items = results.slice(offset, wanted);
  return {
    count: items.length,
    limit,
    offset,
    has_more: results.length > wanted || unread,
    scan_complete: !capped,
    items,
  };
}

async function readLastPage(
  read: (start: number, size: number) => Promise<ItflowRecord[]>,
): Promise<{ start: number; records: ItflowRecord[] }> {
  const firstPage = await read(0, PAGE_SIZE);
  if (firstPage.length < PAGE_SIZE) return { start: 0, records: firstPage };

  const hasRecords = async (page: number) => (await read(page * PAGE_SIZE, 1)).length > 0;

  let last = 0;
  let empty = 1;
  while (await hasRecords(empty)) {
    last = empty;
    empty *= 2;
  }
  while (empty - last > 1) {
    const middle = Math.floor((last + empty) / 2);
    if (await hasRecords(middle)) last = middle;
    else empty = middle;
  }

  // Reads the first page again if it is also the last: a Delete since then may have moved a
  // record into it.
  const start = last * PAGE_SIZE;
  return { start, records: await read(start, PAGE_SIZE) };
}
