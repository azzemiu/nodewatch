import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { ApiException } from '../../../common/errors/api-exception.js';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator.js';
import { Public } from '../decorators/public.decorator.js';
import { AccessTokenService } from '../services/access-token.service.js';
import { SessionService } from '../services/session.service.js';

/**
 * Protects every endpoint that is not marked with `@Public()`. It checks the session on each
 * request, so a revoked session loses access at once and not when its token expires.
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessTokens: AccessTokenService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride(Public, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const user = await this.accessTokens.verify(request.get('authorization'));
    if (!user || !(await this.sessions.isActive(user.sessionId, user.id))) {
      http.getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'A valid access token is required',
      );
    }
    request.user = user;
    return true;
  }
}
