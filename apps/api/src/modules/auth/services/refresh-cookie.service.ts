import { Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { AppConfig } from '../../../config/app-config.js';

const TOKEN_FORMAT = /^[\w-]{43}$/;

/** Carries the refresh token in a cookie that scripts cannot read. */
@Injectable()
export class RefreshCookieService {
  private readonly name: string;
  private readonly options: CookieOptions;

  constructor({ auth, prefix }: AppConfig) {
    // Browsers accept the prefix only from HTTPS, so an insecure page cannot plant the cookie.
    this.name = auth.cookieSecure ? '__Secure-nodewatch_refresh' : 'nodewatch_refresh';
    // No domain, so the cookie belongs to the host of the API and not to its subdomains.
    this.options = {
      httpOnly: true,
      secure: auth.cookieSecure,
      sameSite: 'lax',
      path: `/${prefix}/v1/auth`,
    };
  }

  read(request: Request): string | undefined {
    const cookies = request.cookies as Record<string, unknown>;
    const token = cookies[this.name];
    return typeof token === 'string' && TOKEN_FORMAT.test(token) ? token : undefined;
  }

  write(response: Response, token: string, expiresAt: Date): void {
    const maxAge = Math.max(0, expiresAt.getTime() - Date.now());
    response.cookie(this.name, token, { ...this.options, maxAge });
  }

  clear(response: Response): void {
    response.clearCookie(this.name, this.options);
  }
}
