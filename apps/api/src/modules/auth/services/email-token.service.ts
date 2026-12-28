import { Injectable } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import { AppConfig } from '../../../config/app-config.js';
import { DatabaseService } from '../../../database/database.service.js';
import { digest, generateToken } from '../../../common/security/token.js';

/** Each purpose has its own table, so a token never works for the other one. */
export type TokenPurpose = 'verifyEmail' | 'resetPassword';

type TokenTable = DatabaseTransaction['emailVerificationToken'];

function tableOf(db: DatabaseTransaction, purpose: TokenPurpose): TokenTable {
  // Both models have the same fields, but Prisma generates unrelated types for them.
  return purpose === 'verifyEmail'
    ? db.emailVerificationToken
    : (db.passwordResetToken as unknown as TokenTable);
}

function usable() {
  return { consumedAt: null, revokedAt: null, expiresAt: { gt: new Date() } };
}

/**
 * Manages the tokens that are sent by email. Call the methods that take a transaction inside
 * `UsersService.withLock`, which makes them safe for simultaneous requests.
 */
@Injectable()
export class EmailTokenService {
  private readonly ttlSeconds: Record<TokenPurpose, number>;
  private readonly cooldownMs: number;

  constructor(
    private readonly database: DatabaseService,
    { auth }: AppConfig,
  ) {
    this.ttlSeconds = {
      verifyEmail: auth.emailVerificationTtlSeconds,
      resetPassword: auth.passwordResetTtlSeconds,
    };
    this.cooldownMs = auth.emailCooldownSeconds * 1000;
  }

  /**
   * Creates a token and revokes older ones. Returns undefined when the account has received a
   * token for the same purpose a moment ago.
   */
  async issue(
    purpose: TokenPurpose,
    userId: string,
    tx: DatabaseTransaction,
  ): Promise<string | undefined> {
    const now = Date.now();
    const recent = await tableOf(tx, purpose).findFirst({
      where: { userId, createdAt: { gt: new Date(now - this.cooldownMs) } },
      select: { id: true },
    });
    if (recent) return undefined;

    await this.revokeAll(purpose, userId, tx);
    const token = generateToken();
    await tableOf(tx, purpose).create({
      data: {
        userId,
        tokenDigest: digest(token),
        createdAt: new Date(now),
        expiresAt: new Date(now + this.ttlSeconds[purpose] * 1000),
      },
    });
    return token;
  }

  /** Finds the account of a token that can be used. This does not consume it. */
  async findUserId(purpose: TokenPurpose, token: string): Promise<string | undefined> {
    const found = await tableOf(this.database.client, purpose).findFirst({
      where: { tokenDigest: digest(token), ...usable() },
      select: { userId: true },
    });
    return found?.userId;
  }

  /** Returns false when the token has been used, revoked or has expired in the meantime. */
  async consume(
    purpose: TokenPurpose,
    userId: string,
    token: string,
    tx: DatabaseTransaction,
  ): Promise<boolean> {
    const { count } = await tableOf(tx, purpose).updateMany({
      where: { userId, tokenDigest: digest(token), ...usable() },
      data: { consumedAt: new Date() },
    });
    if (count === 0) return false;
    await this.revokeAll(purpose, userId, tx);
    return true;
  }

  async revokeAll(purpose: TokenPurpose, userId: string, tx: DatabaseTransaction): Promise<void> {
    await tableOf(tx, purpose).updateMany({
      where: { userId, consumedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async deleteExpired(): Promise<number> {
    const where = { expiresAt: { lte: new Date() } };
    const { client } = this.database;
    const verification = await client.emailVerificationToken.deleteMany({ where });
    const reset = await client.passwordResetToken.deleteMany({ where });
    return verification.count + reset.count;
  }
}
