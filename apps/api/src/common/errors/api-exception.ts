import { HttpException, HttpStatus } from '@nestjs/common';

export interface FieldError {
  field: string;
  messages: string[];
}

/** An error whose code and message are written for API consumers. */
export class ApiException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly errors?: FieldError[],
    /** Sent as `Retry-After`. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message, status);
  }
}

/** The same answer for all limits, so that it does not show which one was reached. */
export class RateLimitedException extends ApiException {
  constructor(retryAfterSeconds: number) {
    super(
      HttpStatus.TOO_MANY_REQUESTS,
      'RATE_LIMITED',
      'Too many attempts. Try again later',
      undefined,
      retryAfterSeconds,
    );
  }
}

/** The request collided with others until the attempts were used up. Nothing was changed. */
export class DatabaseConflictException extends ApiException {
  constructor() {
    super(
      HttpStatus.SERVICE_UNAVAILABLE,
      'DATABASE_CONFLICT',
      'The request collided with another one. Try again',
      undefined,
      1,
    );
  }
}

export class DatabaseUnavailableException extends ApiException {
  constructor() {
    super(
      HttpStatus.SERVICE_UNAVAILABLE,
      'DATABASE_UNAVAILABLE',
      'The database is temporarily unavailable',
    );
  }
}
