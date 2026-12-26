import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiException } from '../../../common/errors/api-exception.js';
import { AppConfig } from '../../../config/app-config.js';

export const CSRF_HEADER = 'X-CSRF-Protection';

/**
 * Protects endpoints that rely on the refresh cookie, which browsers attach by themselves.
 * Other sites cannot forge the Origin header. They also cannot add the custom header, because
 * that needs a CORS permission that only trusted origins have.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly trustedOrigins: ReadonlySet<string>;

  constructor({ auth }: AppConfig) {
    this.trustedOrigins = new Set(auth.trustedOrigins);
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.get('origin');
    if (origin && this.trustedOrigins.has(origin) && request.get(CSRF_HEADER) === '1') return true;
    throw new ApiException(
      HttpStatus.FORBIDDEN,
      'CSRF_REJECTED',
      `The request must come from a trusted origin and contain the header ${CSRF_HEADER}: 1`,
    );
  }
}
