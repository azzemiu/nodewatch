import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException } from '../../common/errors/api-exception.js';
import { AppConfig } from '../../config/app-config.js';
import { type UserProfile, UsersService } from '../users/users.service.js';
import type { LoginDto, RegisterDto } from './dto/account.dto.js';
import type { AccessTokenDto, LoginResponseDto } from './dto/session.dto.js';
import { AccessTokenService } from './services/access-token.service.js';
import { PasswordService } from './services/password.service.js';
import { type IssuedSession, SessionService } from './services/session.service.js';

/** A response body, and the session with the refresh token that belongs in the cookie. */
export interface Authentication<Body> {
  body: Body;
  session: IssuedSession;
}

/** Registration, sign-in, renewal and sign-out. */
@Injectable()
export class AuthService {
  private readonly expiresIn: number;

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly accessTokens: AccessTokenService,
    { auth }: AppConfig,
  ) {
    this.expiresIn = auth.accessTokenTtlSeconds;
  }

  async register({ password, ...details }: RegisterDto): Promise<UserProfile> {
    const passwordHash = await this.passwords.hash(password);
    const user = await this.users.create({ ...details, passwordHash });
    if (user) return user;
    throw new ApiException(
      HttpStatus.CONFLICT,
      'EMAIL_ALREADY_REGISTERED',
      'An account with this email address already exists',
    );
  }

  async login(
    { email, password }: LoginDto,
    userAgent: string | undefined,
  ): Promise<Authentication<LoginResponseDto>> {
    const account = await this.users.findForLogin(email);
    const isValid = await this.passwords.verify(account?.passwordHash, password);
    if (!account || !isValid) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'The email address or password is incorrect',
      );
    }
    const session = await this.sessions.create(account.user.id, userAgent);
    return { session, body: { ...(await this.issueAccessToken(session)), user: account.user } };
  }

  /** Returns undefined for every token that is not valid, whatever the reason. */
  async refresh(refreshToken: string): Promise<Authentication<AccessTokenDto> | undefined> {
    const session = await this.sessions.rotate(refreshToken);
    return session && { session, body: await this.issueAccessToken(session) };
  }

  /** Ends the sessions of all credentials that the client presents. Ignores invalid ones. */
  async logout(refreshToken: string | undefined, authorization: string | undefined) {
    if (refreshToken) await this.sessions.revokeByToken(refreshToken);
    const user = await this.accessTokens.verify(authorization);
    if (user) await this.sessions.revoke(user.sessionId, user.id);
  }

  private async issueAccessToken({ userId, sessionId }: IssuedSession): Promise<AccessTokenDto> {
    const accessToken = await this.accessTokens.issue({ id: userId, sessionId });
    return { accessToken, tokenType: 'Bearer', expiresIn: this.expiresIn };
  }
}
