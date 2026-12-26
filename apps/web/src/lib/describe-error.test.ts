import { expect, test } from 'vitest';
import { ApiError } from './api/api-error';
import { SessionEndedError } from './auth/auth-errors';
import { describeError, getFieldErrors, isCancellation } from './describe-error';

const http = (status: number, code?: string, retryAfterSeconds?: number) =>
  new ApiError('http', 'text of the API', { status, code, retryAfterSeconds });

test.each([
  [http(401, 'UNAUTHORIZED'), 'Your session has ended. Sign in again.'],
  [http(401, 'INVALID_CREDENTIALS'), 'The email address or password is incorrect.'],
  [http(401, 'INVALID_REFRESH_TOKEN'), 'Your session has ended. Sign in again.'],
  [http(400, 'INVALID_TOKEN'), 'This link is invalid or has expired. Request a new one.'],
  [http(400, 'INVALID_CURRENT_PASSWORD'), 'The current password is incorrect.'],
  [http(400, 'PASSWORD_UNCHANGED'), 'The new password must be different from the current one.'],
  [http(403, 'EMAIL_NOT_VERIFIED'), 'Verify your email address first.'],
  [
    http(403, 'CSRF_REJECTED'),
    'The request was rejected for security reasons. Reload the page and try again.',
  ],
  [http(404, 'SESSION_NOT_FOUND'), 'This session has already ended.'],
  [http(429, 'RATE_LIMITED', 20), 'Too many attempts. Try again in less than a minute.'],
  [http(429, 'RATE_LIMITED', 60), 'Too many attempts. Try again in 1 minute.'],
  [http(429, 'RATE_LIMITED', 61), 'Too many attempts. Try again in 2 minutes.'],
  [http(429), 'Too many attempts. Try again later.'],
  [http(500, 'INTERNAL_SERVER_ERROR'), 'Something went wrong. Try again later.'],
  [http(503), 'The service is temporarily unavailable. Try again in a moment.'],
  [http(418, 'SOMETHING_NEW'), 'Something went wrong. Try again later.'],
  [new ApiError('timeout', ''), 'The server took too long to respond. Try again.'],
  [new SessionEndedError(), 'Your session has ended. Sign in again.'],
  [new TypeError('x is not a function'), 'Something went wrong. Try again later.'],
])('describes %s', (error, text) => {
  expect(describeError(error)).toBe(text);
});

test('has nothing to say without an error or after a cancellation', () => {
  const cancellation = new DOMException('Aborted', 'AbortError');
  expect(isCancellation(cancellation)).toBe(true);
  expect(describeError(cancellation)).toBeUndefined();
  expect(describeError(undefined)).toBeUndefined();
});

test('returns the first problem of each field', () => {
  const fieldErrors = [{ field: 'email', messages: ['email must be an email', 'second'] }];
  const error = new ApiError('http', '', { status: 400, code: 'VALIDATION_ERROR', fieldErrors });
  expect(getFieldErrors(error)).toEqual({ email: 'email must be an email' });
  expect(getFieldErrors(new Error())).toEqual({});
});
