import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../../config/app-config.js';
import { DatabaseService } from '../../../database/database.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const REFRESH_TOKEN_BYTES = 32;
const USER_AGENT_MAX_LENGTH = 256;
/** Revoked sessions are kept for a while, to investigate incidents. */
const REVOKED_RETENTION_DAYS = 7;

export interface IssuedSession {
  userId: string;
  sessionId: string;
  /** The only place where the token exists in readable form. */
  refreshToken: string;
  expiresAt: Date;
}

export interface ActiveSession {
  id: string;
  userAgent: string | null;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt: Date;
}

/** A fast hash is enough, because the tokens are random and cannot be guessed. */
function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function generateToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

function sanitizeUserAgent(userAgent: string | undefined): string | null {
  const printable = userAgent?.replace(/[^\x20-\x7e]/g, '').trim();
  return printable?.slice(0, USER_AGENT_MAX_LENGTH) || null;
}

function activeAt(now: Date) {
  return { revokedAt: null, expiresAt: { gt: now } };
}

/**
 * Manages sessions and their refresh tokens. The session decides whether its tokens are
 * valid, so revoking it invalidates all of them at once.
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  private readonly ttlMs: number;

  constructor(
    private readonly database: DatabaseService,
    { auth }: AppConfig,
  ) {
    this.ttlMs = auth.sessionTtlDays * DAY_MS;
  }

  async create(userId: string, userAgent: string | undefined): Promise<IssuedSession> {
    const refreshToken = generateToken();
    const expiresAt = new Date(Date.now() + this.ttlMs);
    const { id } = await this.database.client.session.create({
      data: {
        userId,
        expiresAt,
        userAgent: sanitizeUserAgent(userAgent),
        refreshTokens: { create: { tokenDigest: digest(refreshToken), expiresAt } },
      },
      select: { id: true },
    });
    return { userId, sessionId: id, refreshToken, expiresAt };
  }

  /**
   * Exchanges a refresh token for a new one with the same expiration. Returns undefined when
   * the token is not valid. Using a token twice means that it may be stolen, so it ends the
   * session.
   */
  async rotate(token: string): Promise<IssuedSession | undefined> {
    const tokenDigest = digest(token);
    const issued = await this.exchange(tokenDigest);
    // Outside the transaction, so that the revocation is stored in any case.
    if (!issued) await this.revokeIfReused(tokenDigest);
    return issued;
  }

  private exchange(tokenDigest: string): Promise<IssuedSession | undefined> {
    const now = new Date();
    return this.database.client.$transaction(async (tx) => {
      // The row lock lets only one of several simultaneous requests consume the token.
      const consumed = await tx.refreshToken.updateMany({
        where: { tokenDigest, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count === 0) return undefined;

      const { id, sessionId, session } = await tx.refreshToken.findUniqueOrThrow({
        where: { tokenDigest },
        select: {
          id: true,
          sessionId: true,
          session: { select: { userId: true, expiresAt: true } },
        },
      });
      const continued = await tx.session.updateMany({
        where: { id: sessionId, ...activeAt(now) },
        data: { lastActivityAt: now },
      });
      if (continued.count === 0) return undefined;

      const refreshToken = generateToken();
      const { userId, expiresAt } = session;
      await tx.refreshToken.create({
        data: { sessionId, tokenDigest: digest(refreshToken), expiresAt, rotatedFromId: id },
      });
      return { userId, sessionId, refreshToken, expiresAt };
    });
  }

  private async revokeIfReused(tokenDigest: string): Promise<void> {
    const token = await this.database.client.refreshToken.findUnique({
      where: { tokenDigest },
      select: { consumedAt: true, sessionId: true, session: { select: { userId: true } } },
    });
    if (!token?.consumedAt) return;
    const { sessionId, session } = token;
    if (await this.revoke(sessionId, session.userId)) {
      this.logger.warn('Session revoked because a refresh token was reused', {
        sessionId,
        userId: session.userId,
      });
    }
  }

  async isActive(sessionId: string, userId: string): Promise<boolean> {
    const session = await this.database.client.session.findFirst({
      where: { id: sessionId, userId, ...activeAt(new Date()) },
      select: { id: true },
    });
    return session !== null;
  }

  listActive(userId: string): Promise<ActiveSession[]> {
    return this.database.client.session.findMany({
      where: { userId, ...activeAt(new Date()) },
      select: {
        id: true,
        userAgent: true,
        createdAt: true,
        lastActivityAt: true,
        expiresAt: true,
      },
      orderBy: { lastActivityAt: 'desc' },
    });
  }

  /** Returns false when the user has no such active session. */
  async revoke(sessionId: string, userId: string): Promise<boolean> {
    const now = new Date();
    const { count } = await this.database.client.session.updateMany({
      where: { id: sessionId, userId, ...activeAt(now) },
      data: { revokedAt: now },
    });
    return count > 0;
  }

  /** Accepts consumed tokens too, because any holder of a token may end its session. */
  async revokeByToken(token: string): Promise<void> {
    const now = new Date();
    await this.database.client.session.updateMany({
      where: { ...activeAt(now), refreshTokens: { some: { tokenDigest: digest(token) } } },
      data: { revokedAt: now },
    });
  }

  async revokeAll(userId: string): Promise<void> {
    const now = new Date();
    await this.database.client.session.updateMany({
      where: { userId, ...activeAt(now) },
      data: { revokedAt: now },
    });
  }

  /** Deletes expired sessions and old revoked ones, together with their tokens. */
  async deleteEnded(): Promise<number> {
    const now = Date.now();
    const { count } = await this.database.client.session.deleteMany({
      where: {
        OR: [
          { expiresAt: { lte: new Date(now) } },
          { revokedAt: { lte: new Date(now - REVOKED_RETENTION_DAYS * DAY_MS) } },
        ],
      },
    });
    return count;
  }
}
