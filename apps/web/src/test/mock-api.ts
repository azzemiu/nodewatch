import type { ErrorResponse } from '@nodewatch/shared';
import { vi } from 'vitest';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

/** Replaces `fetch` for one test. Nothing reaches the network. */
export function mockFetch(handler: Handler) {
  const mock = vi.fn((url: string, init: RequestInit = {}) =>
    Promise.resolve().then(() => handler(url, init)),
  );
  vi.stubGlobal('fetch', mock);
  return mock;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export function errorBody(change: Partial<ErrorResponse> = {}): ErrorResponse {
  return {
    statusCode: 503,
    code: 'DATABASE_UNAVAILABLE',
    message: 'The database is temporarily unavailable',
    path: '/api/v1/health/ready',
    timestamp: '2026-01-01T12:00:00.000Z',
    requestId: '3f0c8a52-6d0e-4a57-9d3e-0b6f6f1c2a11',
    ...change,
  };
}

/** Never answers, but reacts to cancellation like a browser. */
export function hang({ signal }: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const cancel = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal?.aborted) cancel();
    signal?.addEventListener('abort', cancel);
  });
}

const timestamp = '2026-01-01T12:00:00.000Z';
export const healthy = () => json({ status: 'ok', service: 'nodewatch-api', timestamp });
export const ready = () => json({ status: 'ready', database: 'connected', timestamp });
export const notReady = () => json(errorBody(), 503);
export const refuse = () => {
  throw new TypeError('Failed to fetch');
};
