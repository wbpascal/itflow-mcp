import { DEFAULT_TIMEOUT_MS } from './config.js';

export type QueryValue = string | number | boolean | undefined;
export type QueryParams = Record<string, QueryValue>;
export type JsonBody = Record<string, unknown>;
export type ItflowRecord = Record<string, unknown>;

export interface ItflowRawEnvelope {
  success?: unknown;
  count?: unknown;
  message?: unknown;
  data?: unknown;
  [key: string]: unknown;
}

export interface ListResult<T extends ItflowRecord = ItflowRecord> {
  [key: string]: unknown;
  count: number;
  limit: number;
  offset: number;
  has_more: boolean;
  items: T[];
}

export interface GetResult<T extends ItflowRecord = ItflowRecord> {
  [key: string]: unknown;
  item: T;
}

export interface CreateResult {
  insert_id: number;
  [key: string]: unknown;
}

export interface MutationResult {
  count: number;
  [key: string]: unknown;
}

export type ItflowErrorCode = 'http' | 'api' | 'not_found' | 'network' | 'parse' | 'too_large';

export class ItflowApiError extends Error {
  readonly code: ItflowErrorCode;
  readonly endpoint: string;
  readonly status?: number;
  readonly itflowMessage?: string;

  constructor(options: {
    code: ItflowErrorCode;
    endpoint: string;
    message: string;
    status?: number;
    itflowMessage?: string;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = 'ItflowApiError';
    this.code = options.code;
    this.endpoint = options.endpoint;
    this.status = options.status;
    this.itflowMessage = options.itflowMessage;
  }
}

export interface ItflowClientOptions {
  baseUrl: string;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  userAgent?: string;
}

/** Enough for any JSON error ITFlow answers a download with. */
const MAX_DOWNLOAD_ERROR_BYTES = 64 * 1024;

const EMPTY_READ_MESSAGE_RE = /^No resource\b/i;

function isSuccessFlag(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value.trim().toLowerCase() === 'true';
  }
  return false;
}

function stripUndefined(obj: JsonBody): JsonBody {
  const clean: JsonBody = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

function extractExtraFields(raw: ItflowRawEnvelope): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'success' || key === 'count' || key === 'data' || key === 'message') {
      continue;
    }
    extra[key] = value;
  }
  return extra;
}

function toNetworkError(endpointPath: string, error: unknown): ItflowApiError {
  const detail = error instanceof Error ? error.message : String(error);
  return new ItflowApiError({
    code: 'network',
    endpoint: endpointPath,
    message: `Network error calling ITFlow endpoint ${endpointPath}: ${detail}`,
    cause: error,
  });
}

async function readLimited(
  response: Response,
  endpointPath: string,
  maxBytes: number,
): Promise<Uint8Array> {
  if (!response.body) {
    return new Uint8Array();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > maxBytes) {
        break;
      }
      chunks.push(value);
    }
  } catch (error) {
    throw toNetworkError(endpointPath, error);
  }

  if (size > maxBytes) {
    await reader.cancel().catch(() => undefined);
    throw new ItflowApiError({
      code: 'too_large',
      endpoint: endpointPath,
      status: response.status,
      message: `ITFlow sent more than the limit of ${maxBytes} bytes on ${endpointPath}.`,
    });
  }
  return new Uint8Array(Buffer.concat(chunks));
}

export class ItflowClient {
  private readonly apiBaseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly userAgent: string;

  constructor(options: ItflowClientOptions) {
    const cleanBase = options.baseUrl.replace(/\/+$/, '');
    this.apiBaseUrl = `${cleanBase}/api/v1`;
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.userAgent = options.userAgent ?? 'itflow-mcp/0.1.0';
  }

  buildEndpointUrl(endpointPath: string, query?: QueryParams): string {
    const cleanEndpoint = endpointPath.replace(/^\/+/, '');
    const url = new URL(`${this.apiBaseUrl}/${cleanEndpoint}`);

    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined) {
          continue;
        }
        url.searchParams.set(key, String(value));
      }
    }

    return url.toString();
  }

  private async send(
    method: 'GET' | 'POST',
    endpointPath: string,
    options: { query?: QueryParams; body?: JsonBody; accept?: string } = {},
  ): Promise<Response> {
    const url = this.buildEndpointUrl(endpointPath, options.query);
    const headers: Record<string, string> = {
      'X-API-Key': this.apiKey,
      Accept: options.accept ?? 'application/json',
      'User-Agent': this.userAgent,
    };

    const init: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    };

    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(stripUndefined(options.body ?? {}));
    }

    try {
      return await this.fetchImpl(url, init);
    } catch (error) {
      throw toNetworkError(endpointPath, error);
    }
  }

  private async request(
    method: 'GET' | 'POST',
    endpointPath: string,
    options: { query?: QueryParams; body?: JsonBody } = {},
  ): Promise<{ status: number; envelope: ItflowRawEnvelope }> {
    const response = await this.send(method, endpointPath, options);
    const envelope = this.parseEnvelope(response, endpointPath, await response.text());
    return { status: response.status, envelope };
  }

  /** Parses a JSON response body, throwing for invalid JSON and for HTTP error statuses. */
  private parseEnvelope(
    response: Response,
    endpointPath: string,
    rawText: string,
  ): ItflowRawEnvelope {
    let parsed: unknown;
    if (rawText.trim() !== '') {
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        if (!response.ok) {
          throw new ItflowApiError({
            code: 'http',
            endpoint: endpointPath,
            status: response.status,
            message: `ITFlow returned HTTP ${response.status} on ${endpointPath} (non-JSON body).`,
            cause: error,
          });
        }
        throw new ItflowApiError({
          code: 'parse',
          endpoint: endpointPath,
          status: response.status,
          message: `ITFlow returned invalid JSON on ${endpointPath}.`,
          cause: error,
        });
      }
    } else {
      parsed = {};
    }

    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ItflowApiError({
        code: 'parse',
        endpoint: endpointPath,
        status: response.status,
        message: `ITFlow returned an unexpected JSON shape on ${endpointPath}.`,
      });
    }

    const envelope = parsed as ItflowRawEnvelope;

    if (!response.ok) {
      const itflowMessage =
        typeof envelope.message === 'string' && envelope.message.trim() !== ''
          ? envelope.message.trim()
          : undefined;
      throw new ItflowApiError({
        code: 'http',
        endpoint: endpointPath,
        status: response.status,
        itflowMessage,
        message: itflowMessage
          ? `ITFlow HTTP ${response.status} on ${endpointPath}: ${itflowMessage}`
          : `ITFlow HTTP ${response.status} on ${endpointPath}.`,
      });
    }

    return envelope;
  }

  /**
   * Fetches a raw file, reading at most maxBytes of it into memory. ITFlow serves files
   * as application/octet-stream; anything else is a failure, not the file.
   */
  async download(endpointPath: string, query: QueryParams, maxBytes: number): Promise<Uint8Array> {
    const response = await this.send('GET', endpointPath, {
      query,
      accept: 'application/octet-stream, application/json',
    });
    const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    const isFile = response.ok && contentType === 'application/octet-stream';
    const bytes = await readLimited(
      response,
      endpointPath,
      isFile ? maxBytes : MAX_DOWNLOAD_ERROR_BYTES,
    );
    if (isFile) {
      return bytes;
    }

    const envelope = this.parseEnvelope(response, endpointPath, new TextDecoder().decode(bytes));
    const msg = typeof envelope.message === 'string' ? envelope.message.trim() : '';
    throw new ItflowApiError({
      code: 'api',
      endpoint: endpointPath,
      itflowMessage: msg || undefined,
      message: msg || `ITFlow returned no file on ${endpointPath}.`,
    });
  }

  async list<T extends ItflowRecord = ItflowRecord>(
    endpointPath: string,
    params: QueryParams & { limit?: number; offset?: number } = {},
  ): Promise<ListResult<T>> {
    const limit = Math.max(1, params.limit ?? 50);
    const offset = Math.max(0, params.offset ?? 0);

    const { envelope } = await this.request('GET', endpointPath, {
      query: { ...params, limit, offset },
    });

    if (!isSuccessFlag(envelope.success)) {
      const msg = typeof envelope.message === 'string' ? envelope.message.trim() : '';
      if (EMPTY_READ_MESSAGE_RE.test(msg)) {
        return {
          count: 0,
          limit,
          offset,
          has_more: false,
          items: [],
        };
      }
      throw new ItflowApiError({
        code: 'api',
        endpoint: endpointPath,
        itflowMessage: msg || undefined,
        message: msg || `ITFlow request failed on ${endpointPath}.`,
      });
    }

    const items = Array.isArray(envelope.data) ? (envelope.data as T[]) : [];

    return {
      count: items.length,
      limit,
      offset,
      has_more: items.length >= limit,
      items,
    };
  }

  async get<T extends ItflowRecord = ItflowRecord>(
    endpointPath: string,
    params: QueryParams,
    resourceLabel = 'Record',
  ): Promise<GetResult<T>> {
    const { envelope } = await this.request('GET', endpointPath, {
      query: params,
    });

    if (!isSuccessFlag(envelope.success)) {
      const msg = typeof envelope.message === 'string' ? envelope.message.trim() : '';
      if (EMPTY_READ_MESSAGE_RE.test(msg)) {
        throw new ItflowApiError({
          code: 'not_found',
          endpoint: endpointPath,
          itflowMessage: msg,
          message: `${resourceLabel} not found (${msg}).`,
        });
      }
      throw new ItflowApiError({
        code: 'api',
        endpoint: endpointPath,
        itflowMessage: msg || undefined,
        message: msg || `ITFlow request failed on ${endpointPath}.`,
      });
    }

    const items = Array.isArray(envelope.data) ? (envelope.data as T[]) : [];
    if (items.length === 0) {
      throw new ItflowApiError({
        code: 'not_found',
        endpoint: endpointPath,
        message: `${resourceLabel} not found.`,
      });
    }

    return { item: items[0]! };
  }

  async create(endpointPath: string, body: JsonBody): Promise<CreateResult> {
    const { envelope } = await this.request('POST', endpointPath, { body });

    if (!isSuccessFlag(envelope.success)) {
      const msg = typeof envelope.message === 'string' ? envelope.message.trim() : '';
      throw new ItflowApiError({
        code: 'api',
        endpoint: endpointPath,
        itflowMessage: msg || undefined,
        message: msg || `ITFlow create failed on ${endpointPath}.`,
      });
    }

    const firstRow =
      Array.isArray(envelope.data) && envelope.data.length > 0
        ? (envelope.data[0] as Record<string, unknown>)
        : undefined;
    const rawInsertId = firstRow?.insert_id;
    const insertId =
      typeof rawInsertId === 'number'
        ? rawInsertId
        : typeof rawInsertId === 'string' && rawInsertId.trim() !== ''
          ? Number(rawInsertId)
          : NaN;

    if (!Number.isFinite(insertId)) {
      throw new ItflowApiError({
        code: 'parse',
        endpoint: endpointPath,
        message: `ITFlow reported success on ${endpointPath} but returned no numeric insert_id.`,
      });
    }

    return {
      insert_id: insertId,
      ...extractExtraFields(envelope),
    };
  }

  async mutate(endpointPath: string, body: JsonBody): Promise<MutationResult> {
    const { envelope } = await this.request('POST', endpointPath, { body });

    if (!isSuccessFlag(envelope.success)) {
      const msg = typeof envelope.message === 'string' ? envelope.message.trim() : '';
      throw new ItflowApiError({
        code: 'api',
        endpoint: endpointPath,
        itflowMessage: msg || undefined,
        message: msg || `ITFlow mutation failed on ${endpointPath}.`,
      });
    }

    const count =
      typeof envelope.count === 'number'
        ? envelope.count
        : typeof envelope.count === 'string' && envelope.count.trim() !== ''
          ? Number(envelope.count)
          : 1;

    const result: MutationResult = {
      count: Number.isFinite(count) ? count : 1,
      ...extractExtraFields(envelope),
    };

    if (typeof envelope.message === 'string' && envelope.message.trim() !== '') {
      result.message = envelope.message.trim();
    }
    if (Array.isArray(envelope.data)) {
      result.items = envelope.data;
    }

    return result;
  }
}
