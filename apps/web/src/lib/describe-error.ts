import { SessionEndedError } from './auth/auth-errors';
import { ApiError } from './api/api-error';
import { UnknownOutcomeError } from './outcome';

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
  MEMBER_NOT_FOUND: 'This person is not a member of this workspace any more.',
  OWN_MEMBERSHIP: 'You cannot change your own membership. You can leave the workspace instead.',
  MEMBER_NOT_VERIFIED:
    'This person has not verified their email address yet. Choose somebody else.',
  CONFIRMATION_MISMATCH: 'This is not the current name of the workspace.',
  RECOVERY_PERIOD_OVER: 'The time to restore this workspace is over.',
  OWNER_CANNOT_LEAVE: 'The owner cannot leave the workspace. Ownership must be transferred first.',
  OWNER_IS_ONLY_MEMBER: 'You are the only member, so you cannot leave this workspace.',
  ALREADY_MEMBER: 'This person is already a member of this workspace.',
  MEMBER_LIMIT_REACHED:
    'This workspace is full. Members and open invitations count together, so remove or revoke one first.',
  INVITATION_NOT_FOUND: 'This invitation does not exist any more.',
  INVITATION_PENDING: 'There is already an open invitation for this address.',
  INVITATION_ACCEPTED: 'This invitation was already accepted.',
  INVITATION_DECLINED: 'This invitation was declined.',
  INVITATION_REVOKED: 'This invitation was revoked.',
  INVITATION_EXPIRED: 'This invitation has expired.',
  WRONG_ACCOUNT: 'This invitation is for another email address.',
  EMAIL_CONFIRMATION_REQUIRED: 'Confirm your email address first.',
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
  if (error instanceof UnknownOutcomeError) {
    return error.wasChecked
      ? 'The answer of the server got lost, and nothing has changed. You can try again.'
      : 'The answer of the server got lost, so it is not known whether this worked. Check your connection and try again.';
  }
  if (!(error instanceof ApiError)) return UNEXPECTED;
  if (error.kind !== 'http') return BY_KIND[error.kind];
  if (error.code === 'INVITATION_RECIPIENT_LIMIT') {
    return 'This address has received too many invitations. Try again tomorrow.';
  }
  if (error.code === 'INVITATION_RECENTLY_SENT') {
    return `An invitation went to this address a moment ago. Try again ${describeWait(error.retryAt)}.`;
  }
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
