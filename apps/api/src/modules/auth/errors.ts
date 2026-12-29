import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../../common/errors/api-exception.js';

/** The same answer for unknown, used, replaced and expired tokens. */
export function invalidEmailToken(): ApiException {
  return new ApiException(
    HttpStatus.BAD_REQUEST,
    'INVALID_TOKEN',
    'The link is invalid or has expired. Request a new one',
  );
}

export function invalidCurrentPassword(): ApiException {
  return new ApiException(
    HttpStatus.BAD_REQUEST,
    'INVALID_CURRENT_PASSWORD',
    'The current password is incorrect',
  );
}

/** Clients get a new access token and repeat the request once, or have to sign in again. */
export function unauthorized(): ApiException {
  return new ApiException(
    HttpStatus.UNAUTHORIZED,
    'UNAUTHORIZED',
    'A valid access token is required',
  );
}
