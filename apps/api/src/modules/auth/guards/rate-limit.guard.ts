import { type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerModuleOptions,
} from '@nestjs/throttler';
import { RateLimitedException } from '../../../common/errors/api-exception.js';
import type { RateLimitConfig } from '../../../config/app-config.js';
import type { AuthenticatedUser } from '../decorators/current-user.decorator.js';
import { normalizeEmail } from '../../users/email.js';

type LimitName = Exclude<keyof RateLimitConfig, 'windowSeconds'>;

/** Selects the limits of an endpoint. Each endpoint has its own counters, unless noted below. */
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

/** `WorkspaceAccessGuard` has already checked the membership, so outsiders use up nothing. */
function workspaceTracker({ workspace }: Record<string, unknown>): string {
  // Not the ID in the path, which could be written in several ways.
  return (workspace as { workspaceId?: string } | undefined)?.workspaceId ?? '';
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
  // One counter for all endpoints with this limit. Otherwise each would allow more attempts.
  const generateKey = (_context: ExecutionContext, tracker: string, name: string) =>
    `${name}-${tracker}`;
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
      { ...define('accountChangePerUser'), getTracker: userTracker },
      { ...define('passwordChangePerUser'), getTracker: userTracker },
      { ...define('reauthenticationPerUser'), getTracker: userTracker, generateKey },
      { ...define('workspacePerUser'), getTracker: userTracker },
      { ...define('workspaceChangePerUser'), getTracker: userTracker },
      { ...define('assetChangePerUser'), getTracker: userTracker, generateKey },
      { ...define('invitationPerUser'), getTracker: userTracker, generateKey },
      { ...define('invitationPerWorkspace'), getTracker: workspaceTracker, generateKey },
    ],
  };
}

@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override throwThrottlingException(
    _context: ExecutionContext,
    { timeToBlockExpire }: ThrottlerLimitDetail,
  ): Promise<void> {
    throw new RateLimitedException(timeToBlockExpire);
  }
}
