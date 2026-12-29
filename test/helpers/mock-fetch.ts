export interface RecordedRequest {
  url: string;
  parsedUrl: URL;
  method: string;
  headers: Record<string, string>;
  body?: unknown;
}

export interface MockResponseSpec {
  status?: number;
  body?: unknown;
  rawText?: string;
  /** Send this as a file (application/octet-stream), as files/download.php does. */
  file?: string | Uint8Array | ReadableStream<Uint8Array>;
}

export function createMockFetch(
  responder: (req: RecordedRequest) => MockResponseSpec | Promise<MockResponseSpec>,
) {
  const requests: RecordedRequest[] = [];

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';

    const headers: Record<string, string> = {};
    if (init?.headers) {
      const h = new Headers(init.headers);
      h.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });
    }

    let body: unknown;
    if (typeof init?.body === 'string' && init.body.length > 0) {
      body = JSON.parse(init.body);
    }

    const record: RecordedRequest = {
      url,
      parsedUrl: new URL(url),
      method,
      headers,
      body,
    };
    requests.push(record);

    const spec = await responder(record);
    const status = spec.status ?? 200;
    if (spec.file !== undefined) {
      return new Response(spec.file as ConstructorParameters<typeof Response>[0], {
        status,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
    }
    const text = spec.rawText ?? JSON.stringify(spec.body);

    return new Response(text, {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  return { fetchImpl, requests };
}
