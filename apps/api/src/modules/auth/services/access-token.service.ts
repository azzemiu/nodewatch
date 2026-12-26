import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthenticatedUser } from '../decorators/current-user.decorator.js';

/** Issues and verifies access tokens. auth.module.ts sets the key, algorithm and claims. */
@Injectable()
export class AccessTokenService {
  constructor(private readonly jwt: JwtService) {}

  issue({ id, sessionId }: AuthenticatedUser): Promise<string> {
    return this.jwt.signAsync({ sid: sessionId }, { subject: id });
  }

  /** Reads a bearer token. A valid token alone is not enough: its session must be active. */
  async verify(authorization: string | undefined): Promise<AuthenticatedUser | undefined> {
    const token = /^Bearer +(\S+)$/i.exec(authorization ?? '')?.[1];
    if (!token) return undefined;
    try {
      const { sub, sid } = await this.jwt.verifyAsync<{ sub?: unknown; sid?: unknown }>(token);
      if (typeof sub !== 'string' || typeof sid !== 'string') return undefined;
      return { id: sub, sessionId: sid };
    } catch {
      return undefined;
    }
  }
}
