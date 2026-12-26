import { type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerModuleOptions,
} from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiException } from '../../../common/errors/api-exception.js';
import type { RateLimitConfig } from '../../../config/app-config.js';
import type { AuthenticatedUser } from '../decorators/current-user.decorator.js';
import { normalizeEmail } from '../../users/email.js';

type LimitName = Exclude<keyof RateLimitConfig, 'windowSeconds'>;

/** Selects the limits of an endpoint. Each endpoint has its own counters. */
export const RateLimit = Reflector.createDecorator<LimitName[]>();

/** Runs before validation, so the body can contain anything. */
function accountTracker({ body }: Record<string, unknown>): string {
  const email = (body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' ? normalizeEmail(email) : '';
}

/** The global guard has already verified the access token. */
function userTracker({ user }: Record<string, unknown>): string {
  return (user as AuthenticatedUser | undefined)?.id ?? '';
}

/** Limits count by client address, or by network for IPv6, unless they have a tracker. */
export function createRateLimits(
  { windowSeconds, ...limits }: RateLimitConfig,
  reflector: Reflector,
): ThrottlerModuleOptions {
  const define = (name: LimitName) => ({
    name,
    limit: limits[name],
    ttl: windowSeconds * 1000,
    skipIf: (context: ExecutionContext) =>
      !reflector.get(RateLimit, context.getHandler())?.includes(name),
  });
  return {
    setHeaders: false,
    // The address comes first, so blocked clients do not use up the limit of an account.
    throttlers: [
      define('registerPerIp'),
      define('loginPerIp'),
      { ...define('loginPerAccount'), getTracker: accountTracker },
      define('refreshPerIp'),
      define('emailPerIp'),
      { ...define('emailPerAccount'), getTracker: accountTracker },
      define('tokenPerIp'),
      { ...define('passwordChangePerUser'), getTracker: userTracker },
    ],
  };
}

@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override throwThrottlingException(
    context: ExecutionContext,
    { timeToBlockExpire }: ThrottlerLimitDetail,
  ): Promise<void> {
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('Retry-After', timeToBlockExpire);
    throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      'RATE_LIMITED',
      'Too many attempts. Try again later',
    );
  }
}
