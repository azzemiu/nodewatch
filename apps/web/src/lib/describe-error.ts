import { SessionEndedError } from './auth/auth-errors';
import { ApiError } from './api/api-error';

const UNEXPECTED = 'Something went wrong. Try again later.';
const SIGN_IN_AGAIN = 'Your session has ended. Sign in again.';

const BY_CODE: Record<string, string> = {
  VALIDATION_ERROR: 'Some of the information is not valid. Check your entries.',
  UNAUTHORIZED: SIGN_IN_AGAIN,
  // Does not say which of the two is wrong, like the API.
  INVALID_CREDENTIALS: 'The email address or password is incorrect.',
  INVALID_REFRESH_TOKEN: SIGN_IN_AGAIN,
  INVALID_TOKEN: 'This link is invalid or has expired. Request a new one.',
  INVALID_CURRENT_PASSWORD: 'The current password is incorrect.',
  PASSWORD_UNCHANGED: 'The new password must be different from the current one.',
  EMAIL_NOT_VERIFIED: 'Verify your email address first.',
  WORKSPACE_NOT_FOUND: 'You do not have access to this workspace, or it was deleted.',
  PERMISSION_DENIED: 'Your role in this workspace does not allow this.',
  CSRF_REJECTED: 'The request was rejected for security reasons. Reload the page and try again.',
  SESSION_NOT_FOUND: 'This session has already ended.',
  DATABASE_UNAVAILABLE: 'The service is temporarily unavailable. Try again in a moment.',
};

const BY_KIND: Record<Exclude<ApiError['kind'], 'http'>, string> = {
  network: 'The server could not be reached. Check your connection and try again.',
  timeout: 'The server took too long to respond. Try again.',
  'invalid-response': UNEXPECTED,
};

function describeWait(retryAt: number | undefined): string {
  if (retryAt === undefined) return 'later';
  const seconds = Math.ceil((retryAt - Date.now()) / 1000);
  if (seconds < 60) return 'in less than a minute';
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? 'in 1 minute' : `in ${minutes} minutes`;
}

/** Text for users. Undefined when nothing failed, for example after a cancellation. */
export function describeError(error: unknown): string | undefined {
  if (error === undefined || error === null || isCancellation(error)) return undefined;
  if (error instanceof SessionEndedError) return SIGN_IN_AGAIN;
  if (!(error instanceof ApiError)) return UNEXPECTED;
  if (error.kind !== 'http') return BY_KIND[error.kind];
  if (error.status === 429) {
    return `Too many attempts. Try again ${describeWait(error.retryAt)}.`;
  }
  const known = BY_CODE[error.code ?? ''];
  if (known) return known;
  return error.status === 502 || error.status === 503 || error.status === 504
    ? 'The service is temporarily unavailable. Try again in a moment.'
    : UNEXPECTED;
}

/** The request was stopped on purpose, so there is nothing to report. */
export function isCancellation(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** The first problem of each field, by the name of the field in the request. */
export function getFieldErrors(error: unknown): Partial<Record<string, string>> {
  if (!(error instanceof ApiError)) return {};
  return Object.fromEntries(
    error.fieldErrors.map(({ field, messages }) => [field, messages[0] ?? 'is not valid']),
  );
}
