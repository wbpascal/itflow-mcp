import { describe, expect, it } from 'vitest';
import { ItflowApiError, ItflowClient } from '../src/client.js';
import { createMockFetch } from './helpers/mock-fetch.js';

describe('ItflowClient', () => {
  it('sends X-API-Key header only and supports custom subpaths', async () => {
    const { fetchImpl, requests } = createMockFetch(() => ({
      body: {
        success: 'True',
        count: 1,
        data: [{ client_id: '7', client_name: 'Hyperneon' }],
      },
    }));

    const client = new ItflowClient({
      baseUrl: 'https://example.com/itflow',
      apiKey: 'top-secret-key',
      fetchImpl,
    });

    const result = await client.list('clients/read.php', { limit: 10, offset: 0 });

    expect(requests).toHaveLength(1);
    const req = requests[0]!;
    expect(req.method).toBe('GET');
    expect(req.parsedUrl.origin + req.parsedUrl.pathname).toBe(
      'https://example.com/itflow/api/v1/clients/read.php',
    );
    expect(req.parsedUrl.searchParams.get('api_key')).toBeNull();
    expect(req.parsedUrl.searchParams.get('limit')).toBe('10');
    expect(req.parsedUrl.searchParams.get('offset')).toBe('0');
    expect(req.headers['x-api-key']).toBe('top-secret-key');

    expect(result).toEqual({
      count: 1,
      limit: 10,
      offset: 0,
      has_more: false,
      items: [{ client_id: '7', client_name: 'Hyperneon' }],
    });
  });

  it('sets has_more=true when returned count matches limit', async () => {
    const { fetchImpl } = createMockFetch(() => ({
      body: {
        success: 'True',
        count: 2,
        data: [{ ticket_id: '1' }, { ticket_id: '2' }],
      },
    }));

    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const result = await client.list('tickets/read.php', { limit: 2, offset: 4 });
    expect(result.has_more).toBe(true);
    expect(result.offset).toBe(4);
    expect(result.count).toBe(2);
  });

  it('normalizes ITFlow empty-read "No resource" envelope into an empty list', async () => {
    const { fetchImpl } = createMockFetch(() => ({
      body: {
        success: 'False',
        message: 'No resource (for this client and company) with the specified parameter(s).',
      },
    }));

    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const listResult = await client.list('tickets/read.php', { client_id: 99 });
    expect(listResult).toEqual({
      count: 0,
      limit: 50,
      offset: 0,
      has_more: false,
      items: [],
    });

    await expect(
      client.get('tickets/read.php', { ticket_id: 999 }, 'Ticket'),
    ).rejects.toMatchObject({
      name: 'ItflowApiError',
      code: 'not_found',
    });
  });

  it('preserves extra top-level metadata from create.php responses', async () => {
    const { fetchImpl, requests } = createMockFetch(() => ({
      body: {
        success: 'True',
        count: '1',
        ticket_reference: 'TCK-42',
        ticket_url: 'https://itflow.hyperneon.io/guest/guest_view_ticket.php?id=42',
        data: [{ insert_id: 42 }],
      },
    }));

    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const result = await client.create('tickets/create.php', {
      client_id: 5,
      ticket_subject: 'Test',
      ignored_field: undefined,
    });

    expect(requests[0]!.method).toBe('POST');
    expect(requests[0]!.body).toEqual({ client_id: 5, ticket_subject: 'Test' });
    expect(result).toEqual({
      insert_id: 42,
      ticket_reference: 'TCK-42',
      ticket_url: 'https://itflow.hyperneon.io/guest/guest_view_ticket.php?id=42',
    });
  });

  it('surfaces HTTP 401/403 and API failure messages without leaking API key', async () => {
    const { fetchImpl } = createMockFetch(() => ({
      status: 403,
      body: {
        success: 'False',
        message: 'The user linked to this API key does not have access to the target client.',
      },
    }));

    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'super-secret-do-not-leak',
      fetchImpl,
    });

    let caught: unknown;
    try {
      await client.mutate('tickets/close.php', { ticket_id: 1, client_id: 2 });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ItflowApiError);
    const err = caught as ItflowApiError;
    expect(err.status).toBe(403);
    expect(err.message).toContain('does not have access to the target client');
    expect(err.message).not.toContain('super-secret-do-not-leak');
  });

  it('preserves advisory message and returned items from mutate responses when present', async () => {
    const { fetchImpl } = createMockFetch(() => ({
      body: {
        success: 'True',
        count: 2,
        message: 'Added VIP',
        data: [{ tag_id: 1, tag_name: 'VIP' }],
      },
    }));

    const client = new ItflowClient({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'k',
      fetchImpl,
    });

    const result = await client.mutate('tags/update.php', { kind: 'client', record_id: 5, tags: ['VIP'] });
    expect(result).toEqual({
      count: 2,
      message: 'Added VIP',
      items: [{ tag_id: 1, tag_name: 'VIP' }],
    });
  });
});
