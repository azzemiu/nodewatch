import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException } from '../../common/errors/api-exception.js';
import { AppConfig } from '../../config/app-config.js';
import { UsersService } from '../users/users.service.js';
import type { AuthenticatedUser } from './decorators/current-user.decorator.js';
import type { LoginDto, RegisterDto } from './dto/account.dto.js';
import type { AccessTokenDto, LoginResponseDto } from './dto/session.dto.js';
import { unauthorized } from './errors.js';
import { EmailVerificationService } from './email-verification.service.js';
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
    private readonly verification: EmailVerificationService,
    { auth }: AppConfig,
  ) {
    this.expiresIn = auth.accessTokenTtlSeconds;
  }

  /**
   * Creates an account and sends a verification email. The caller learns nothing when the
   * address is taken, and the existing account is not changed. Its owner gets no email either:
   * a verification link would let someone else's registration pass for their own.
   */
  async register({ password, ...details }: RegisterDto): Promise<void> {
    const passwordHash = await this.passwords.hash(password);
    const user = await this.users.create({ ...details, passwordHash });
    if (user) this.verification.sendTo(user);
  }

  async login(
    { email, password }: LoginDto,
    userAgent: string | undefined,
  ): Promise<Authentication<LoginResponseDto>> {
    const account = await this.users.findForLogin(email);
    const isValid = await this.passwords.verify(account?.passwordHash, password);
    const session =
      account && isValid
        ? await this.startSession(account.user.id, account.passwordHash, userAgent)
        : undefined;
    if (!account || !session) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'The email address or password is incorrect',
      );
    }
    return { session, body: { ...(await this.issueAccessToken(session)), user: account.user } };
  }

  /**
   * Checking a password takes a while, and it can be changed in the meantime. The session is
   * created only if the checked password is still the current one.
   */
  private startSession(
    userId: string,
    checkedHash: string | undefined,
    userAgent: string | undefined,
  ): Promise<IssuedSession | undefined> {
    return this.users.withLock(userId, async (tx) => {
      if ((await this.users.findPasswordHash(userId, tx)) !== checkedHash) return undefined;
      return this.sessions.create(userId, userAgent, tx);
    });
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

  /**
   * Ends all sessions of the user except the one that asks. Signing in uses the same lock, so a
   * session that starts at the same moment either ends too or started after this. The session that
   * asks is checked again with the lock. Otherwise two sessions could end each other.
   */
  logoutOthers(user: AuthenticatedUser): Promise<number> {
    return this.users.withLock(user.id, async (tx) => {
      if (!(await this.sessions.isActive(user.sessionId, user.id, tx))) throw unauthorized();
      return this.sessions.revokeOthers(user, tx);
    });
  }

  private async issueAccessToken({ userId, sessionId }: IssuedSession): Promise<AccessTokenDto> {
    const accessToken = await this.accessTokens.issue({ id: userId, sessionId });
    return { accessToken, tokenType: 'Bearer', expiresIn: this.expiresIn };
  }
}
