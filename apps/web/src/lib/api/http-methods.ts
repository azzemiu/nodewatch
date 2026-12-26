import type { z } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** Starts with a slash and is relative to the base URL. Encode variable parts. */
export type ApiPath = `/${string}`;

export interface RequestOptions {
  /** Added to the path. Undefined values are left out. */
  query?: Record<string, string | number | boolean | undefined>;
  /** Cancels the request. The promise then rejects with the reason of the signal. */
  signal?: AbortSignal | undefined;
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Use `include` for endpoints that read, set or remove the refresh cookie. */
  credentials?: RequestCredentials;
  /** Lets the browser finish the request when the user leaves the page. */
  keepalive?: boolean;
}

/** Checks the response, which also determines its type. */
interface WithSchema<T> {
  schema: z.ZodType<T>;
}

interface WithBody {
  /** Sent as JSON. */
  body?: unknown;
}

export interface ApiRequest extends RequestOptions, WithBody, Partial<WithSchema<unknown>> {}

/** Typed methods for clients that differ only in how they send a request. */
export abstract class HttpMethods {
  /** Without a schema, the content of the response is ignored. */
  get<T>(path: ApiPath, options: RequestOptions & WithSchema<T>): Promise<T>;
  get(path: ApiPath, options?: RequestOptions): Promise<void>;
  get(path: ApiPath, options?: ApiRequest): Promise<unknown> {
    return this.request('GET', path, options);
  }

  post<T>(path: ApiPath, options: RequestOptions & WithBody & WithSchema<T>): Promise<T>;
  post(path: ApiPath, options?: RequestOptions & WithBody): Promise<void>;
  post(path: ApiPath, options?: ApiRequest): Promise<unknown> {
    return this.request('POST', path, options);
  }

  put<T>(path: ApiPath, options: RequestOptions & WithBody & WithSchema<T>): Promise<T>;
  put(path: ApiPath, options?: RequestOptions & WithBody): Promise<void>;
  put(path: ApiPath, options?: ApiRequest): Promise<unknown> {
    return this.request('PUT', path, options);
  }

  patch<T>(path: ApiPath, options: RequestOptions & WithBody & WithSchema<T>): Promise<T>;
  patch(path: ApiPath, options?: RequestOptions & WithBody): Promise<void>;
  patch(path: ApiPath, options?: ApiRequest): Promise<unknown> {
    return this.request('PATCH', path, options);
  }

  delete<T>(path: ApiPath, options: RequestOptions & WithSchema<T>): Promise<T>;
  delete(path: ApiPath, options?: RequestOptions): Promise<void>;
  delete(path: ApiPath, options?: ApiRequest): Promise<unknown> {
    return this.request('DELETE', path, options);
  }

  abstract request(method: HttpMethod, path: ApiPath, options?: ApiRequest): Promise<unknown>;
}
