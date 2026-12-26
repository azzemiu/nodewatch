import type { ErrorResponse } from '@nodewatch/shared';
import { z } from 'zod';
import { ApiError } from './api-error';
import { type ApiPath, type ApiRequest, type HttpMethod, HttpMethods } from './http-methods';

const DEFAULT_TIMEOUT_MS = 15_000;

const errorResponseSchema = z.object({
  statusCode: z.number(),
  code: z.string(),
  message: z.string(),
  path: z.string(),
  timestamp: z.string(),
  requestId: z.string(),
  errors: z.array(z.object({ field: z.string(), messages: z.array(z.string()) })).optional(),
}) satisfies z.ZodType<ErrorResponse>;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The header contains seconds or a date. */
function readRetryAfter(headers: Headers): number | undefined {
  const value = headers.get('Retry-After');
  if (!value) return undefined;
  const seconds = /^\d+$/.test(value) ? Number(value) : (Date.parse(value) - Date.now()) / 1000;
  return Number.isNaN(seconds) ? undefined : Math.max(0, Math.ceil(seconds));
}

function describeFailure(response: Response, text: string): ApiError {
  const { status, headers } = response;
  // A proxy can answer instead of the API, with a page that is of no use to anyone.
  const { data } = errorResponseSchema.safeParse(parseJson(text));
  return new ApiError('http', data?.message ?? 'The request could not be completed', {
    status,
    code: data?.code,
    requestId: data?.requestId ?? headers.get('X-Request-Id') ?? undefined,
    retryAfterSeconds: readRetryAfter(headers),
    fieldErrors: data?.errors,
  });
}

/**
 * Sends public requests to the API. It never repeats a request, follows no redirects and
 * knows no credentials. Use `protectedApi` from `@/lib/auth/auth` for everything else.
 */
export class ApiClient extends HttpMethods {
  constructor(private readonly baseUrl: string) {
    super();
  }

  override async request(
    method: HttpMethod,
    path: ApiPath,
    options: ApiRequest = {},
  ): Promise<unknown> {
    const { response, text } = await this.send(method, path, options);
    if (!response.ok) throw describeFailure(response, text);
    if (!options.schema) return undefined;

    const result = options.schema.safeParse(parseJson(text));
    if (result.success) return result.data;
    throw new ApiError('invalid-response', 'The server sent an unexpected response', {
      status: response.status,
      requestId: response.headers.get('X-Request-Id') ?? undefined,
      cause: result.error,
    });
  }

  /** The time limit covers the body too, not only the headers. */
  private async send(
    method: HttpMethod,
    path: ApiPath,
    options: ApiRequest,
  ): Promise<{ response: Response; text: string }> {
    const { query, signal, timeoutMs = DEFAULT_TIMEOUT_MS, headers, credentials, body } = options;
    // Mistakes in the code, so they must not look like a failed connection.
    const url = this.buildUrl(path, query);
    const content = body === undefined ? undefined : JSON.stringify(body);

    signal?.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    let isTimeout = false;
    const timer = setTimeout(() => {
      isTimeout = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        method,
        headers: {
          Accept: 'application/json',
          ...(content !== undefined && { 'Content-Type': 'application/json' }),
          ...headers,
        },
        signal: controller.signal,
        ...(credentials && { credentials }),
        ...(options.keepalive && { keepalive: true }),
        ...(content !== undefined && { body: content }),
        // A redirect could carry passwords and tokens to another server.
        redirect: 'error',
      });
      return { response, text: await response.text() };
    } catch (cause) {
      signal?.throwIfAborted();
      if (isTimeout) {
        throw new ApiError('timeout', 'The server took too long to respond', { cause });
      }
      throw new ApiError('network', 'The server could not be reached', { cause });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  /** Requests can carry credentials, so they must never leave the configured API. */
  private buildUrl(path: ApiPath, query: ApiRequest['query'] = {}): string {
    const url = new URL(this.baseUrl + path);
    if (!url.href.startsWith(`${this.baseUrl}/`)) throw new Error('The path leaves the API');
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.append(name, String(value));
    }
    return url.href;
  }
}
