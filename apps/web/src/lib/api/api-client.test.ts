import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { errorBody, hang, json, mockFetch, refuse } from '@/test/mock-api';
import { ApiClient } from './api-client';
import { ApiError, isTemporary } from './api-error';

const client = new ApiClient('https://api.example.com/v1');
const schema = z.object({ id: z.number() });

async function failureOf(promise: Promise<unknown>): Promise<ApiError> {
  const error: unknown = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ApiError)) throw new Error('Expected an ApiError', { cause: error });
  return error;
}

test('returns checked data', async () => {
  const fetch = mockFetch(() => json({ id: 7, extra: true }));
  expect(await client.get('/items/7', { schema })).toEqual({ id: 7 });
  const [url, init] = fetch.mock.calls[0] ?? [];
  expect(url).toBe('https://api.example.com/v1/items/7');
  expect(init?.method).toBe('GET');
  expect(init?.body).toBeUndefined();
  expect(init?.headers).toEqual({ Accept: 'application/json' });
});

test.each(['post', 'put', 'patch'] as const)('%s sends JSON', async (method) => {
  const fetch = mockFetch(() => json({ id: 1 }));
  await client[method]('/items', { schema, body: { name: 'Zoë' } });
  const [, init] = fetch.mock.calls[0] ?? [];
  expect(init?.method).toBe(method.toUpperCase());
  expect(init?.body).toBe('{"name":"Zoë"}');
  expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' });
});

test('accepts empty responses, and passes headers and credentials on', async () => {
  const fetch = mockFetch(() => new Response(null, { status: 204 }));
  const options = { headers: { Authorization: 'Bearer x' }, credentials: 'include' } as const;
  expect(await client.delete('/items/1', options)).toBeUndefined();
  const [, init] = fetch.mock.calls[0] ?? [];
  expect(init).toMatchObject({ method: 'DELETE', credentials: 'include' });
  expect(init?.headers).toMatchObject({ Authorization: 'Bearer x' });
});

test('describes errors of the API', async () => {
  const errors = [{ field: 'name', messages: ['name must be a string'] }];
  const body = errorBody({ statusCode: 429, code: 'RATE_LIMITED', message: 'Slow down', errors });
  mockFetch(() => json(body, 429, { 'Retry-After': '120' }));
  expect(await failureOf(client.get('/items'))).toMatchObject({
    kind: 'http',
    status: 429,
    code: 'RATE_LIMITED',
    message: 'Slow down',
    requestId: body.requestId,
    retryAfterSeconds: 120,
    fieldErrors: errors,
  });
});

test('does not show the content of foreign error pages', async () => {
  const headers = { 'X-Request-Id': 'abc', 'Retry-After': 'soon' };
  mockFetch(() => new Response('<h1>nginx at 10.0.0.1</h1>', { status: 502, headers }));
  const error = await failureOf(client.get('/items'));
  expect(error).toMatchObject({ kind: 'http', status: 502, requestId: 'abc' });
  expect(error.message).toBe('The request could not be completed');
  expect(error.code).toBeUndefined();
  expect(error.retryAfterSeconds).toBeUndefined();
});

test('reads Retry-After dates', async () => {
  const date = new Date(Date.now() + 60_000).toUTCString();
  mockFetch(() => json({}, 503, { 'Retry-After': date }));
  const { retryAfterSeconds } = await failureOf(client.get('/items'));
  expect(retryAfterSeconds).toBeGreaterThan(55);
  expect(retryAfterSeconds).toBeLessThanOrEqual(60);
});

test.each([
  ['other data', () => json({ id: 'seven' })],
  ['HTML', () => new Response('<!doctype html>')],
  ['nothing', () => new Response(null, { status: 204 })],
])('rejects %s where data is expected', async (_name, respond) => {
  mockFetch(respond);
  expect(await failureOf(client.get('/items', { schema }))).toMatchObject({
    kind: 'invalid-response',
    message: 'The server sent an unexpected response',
  });
});

test('reports connection failures, and never repeats a request', async () => {
  const fetch = mockFetch(refuse);
  const error = await failureOf(client.post('/items', { body: {} }));
  expect(error).toMatchObject({ kind: 'network', message: 'The server could not be reached' });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('gives up after the time limit, also while the body arrives', async () => {
  vi.useFakeTimers();
  mockFetch((_url, init) => hang(init));
  const headers = failureOf(client.get('/slow', { timeoutMs: 500 }));
  await vi.advanceTimersByTimeAsync(499);
  await vi.advanceTimersByTimeAsync(1);
  expect((await headers).kind).toBe('timeout');

  mockFetch((_url, init) => {
    const body = new ReadableStream({
      start: (stream) => init.signal?.addEventListener('abort', () => stream.error()),
    });
    return new Response(body);
  });
  const body = failureOf(client.get('/slow', { timeoutMs: 500 }));
  await vi.advanceTimersByTimeAsync(500);
  expect((await body).kind).toBe('timeout');
  expect(vi.getTimerCount()).toBe(0);
});

test('cancellation is not reported as a failure of the API', async () => {
  const fetch = mockFetch((_url, init) => hang(init));
  const controller = new AbortController();
  const request = client.get('/slow', { signal: controller.signal });
  controller.abort();
  await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);

  await expect(client.get('/slow', { signal: controller.signal })).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('only failures that can pass by themselves are temporary', () => {
  const http = (status: number) => new ApiError('http', '', { status });
  const temporary = [new ApiError('network', ''), new ApiError('timeout', ''), http(503)];
  const permanent = [http(400), http(401), http(403), http(429), http(500), new Error('bug')];
  expect(temporary.map(isTemporary)).toEqual([true, true, true]);
  expect(permanent.some(isTemporary)).toBe(false);
});

test('builds addresses that stay within the API', async () => {
  const fetch = mockFetch(() => json({ id: 1 }));
  const query = { search: 'a&b=c', page: 2, archived: undefined };
  await client.get('/items', { schema, query });
  expect(fetch.mock.calls[0]?.[0]).toBe('https://api.example.com/v1/items?search=a%26b%3Dc&page=2');
  for (const path of ['/../v2/items', '/%2e%2e/v2'] as const) {
    await expect(client.get(path)).rejects.toThrow('The path leaves the API');
  }
  await client.get('//evil.example/items');
  expect(new URL(fetch.mock.calls[1]?.[0] ?? '').host).toBe('api.example.com');
});

test('follows no redirects, which could carry credentials to another server', async () => {
  const fetch = mockFetch(() => json({ id: 1 }));
  await client.post('/items', { body: {} });
  expect(fetch.mock.calls[0]?.[1]?.redirect).toBe('error');
});
