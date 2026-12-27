import type { FieldError } from '@nodewatch/shared';

/**
 * - `http`: the API answered with an error status
 * - `network`: no answer, for example because the API is down or CORS blocks it
 * - `timeout`: no complete answer in time
 * - `invalid-response`: a success status with content that does not match the contract
 */
export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'invalid-response';

interface ApiErrorDetails {
  status?: number | undefined;
  code?: string | undefined;
  requestId?: string | undefined;
  retryAfterSeconds?: number | undefined;
  fieldErrors?: FieldError[] | undefined;
  cause?: unknown;
}

/** A failed request. The message can be shown to users. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly status: number | undefined;
  /** Stable code of the API for client logic, such as `RATE_LIMITED`. */
  readonly code: string | undefined;
  /** Identifies the request in the logs of the API. */
  readonly requestId: string | undefined;
  readonly retryAfterSeconds: number | undefined;
  /** The same as a time in milliseconds, which stays right while somebody waits. */
  readonly retryAt: number | undefined;
  readonly fieldErrors: FieldError[];

  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    { status, code, requestId, retryAfterSeconds, fieldErrors, cause }: ApiErrorDetails = {},
  ) {
    super(message, { cause });
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
    this.retryAt =
      retryAfterSeconds === undefined ? undefined : Date.now() + retryAfterSeconds * 1000;
    this.fieldErrors = fieldErrors ?? [];
  }
}

const TEMPORARY_STATUSES = new Set([502, 503, 504]);

/** Whether the same request could succeed a moment later. Never true for client errors. */
export function isTemporary(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.kind === 'http') return TEMPORARY_STATUSES.has(error.status ?? 0);
  return error.kind === 'network' || error.kind === 'timeout';
}
