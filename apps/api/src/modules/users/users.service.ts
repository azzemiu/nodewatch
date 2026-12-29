import { Injectable } from '@nestjs/common';
import { type DatabaseTransaction, isUniqueViolation } from '@nodewatch/db';
import { DatabaseService } from '../../database/database.service.js';

export interface UserSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

export interface UserProfile extends UserSummary {
  emailVerifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewUser {
  /** Must be normalized with `normalizeEmail`. */
  email: string;
  firstName: string;
  lastName: string;
  passwordHash: string;
}

const SUMMARY = { id: true, email: true, firstName: true, lastName: true } as const;
const PROFILE = { ...SUMMARY, emailVerifiedAt: true, createdAt: true, updatedAt: true } as const;

/**
 * Reads and writes accounts. Password hashes leave it only through `findForLogin` and
 * `findPasswordHash`.
 */
@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService) {}

  /**
   * Creates an account and its password credential in one transaction. Returns undefined
   * when the address is taken. The unique index decides, so simultaneous requests are safe.
   */
  async create({ passwordHash, ...user }: NewUser): Promise<UserProfile | undefined> {
    try {
      return await this.database.client.user.create({
        data: { ...user, credential: { create: { passwordHash } } },
        select: PROFILE,
      });
    } catch (error) {
      if (isUniqueViolation(error)) return undefined;
      throw error;
    }
  }

  async findForLogin(
    email: string,
  ): Promise<{ user: UserSummary; passwordHash: string | undefined } | undefined> {
    const found = await this.database.client.user.findUnique({
      where: { email },
      select: { ...SUMMARY, credential: { select: { passwordHash: true } } },
    });
    if (!found) return undefined;
    const { credential, ...user } = found;
    return { user, passwordHash: credential?.passwordHash };
  }

  findByEmail(email: string): Promise<UserProfile | null> {
    return this.database.client.user.findUnique({ where: { email }, select: PROFILE });
  }

  async findPasswordHash(
    userId: string,
    db: DatabaseTransaction = this.database.client,
  ): Promise<string | undefined> {
    const credential = await db.passwordCredential.findUnique({
      where: { userId },
      select: { passwordHash: true },
    });
    return credential?.passwordHash;
  }

  /**
   * Runs a transaction that has the account to itself. Everything that depends on the
   * password or replaces tokens uses it, so those operations cannot overlap. Lock the account
   * before any other row, because a different order could cause deadlocks.
   */
  withLock<Result>(
    userId: string,
    work: (tx: DatabaseTransaction) => Promise<Result>,
  ): Promise<Result> {
    return this.database.transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
      return work(tx);
    });
  }

  /** The first proof is kept. Each further one shows that the mailbox still belongs to the user. */
  async markEmailVerified(userId: string, tx: DatabaseTransaction): Promise<void> {
    const now = new Date();
    await tx.user.update({
      where: { id: userId },
      data: { emailConfirmedAt: now },
      select: { id: true },
    });
    await tx.user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: now },
    });
  }

  /** Also gives a password to accounts that have none. */
  async setPassword(userId: string, passwordHash: string, tx: DatabaseTransaction): Promise<void> {
    const change = { passwordHash, passwordUpdatedAt: new Date() };
    await tx.passwordCredential.upsert({
      where: { userId },
      create: { userId, ...change },
      update: change,
    });
  }

  /** An unchanged name writes nothing, so `updatedAt` stays the time of the latest change. */
  async updateName(
    id: string,
    { firstName, lastName }: Pick<UserSummary, 'firstName' | 'lastName'>,
  ): Promise<UserProfile> {
    await this.database.client.user.updateMany({
      where: { id, NOT: { firstName, lastName } },
      data: { firstName, lastName },
    });
    return this.getProfile(id);
  }

  getProfile(id: string): Promise<UserProfile> {
    return this.database.client.user.findUniqueOrThrow({ where: { id }, select: PROFILE });
  }
}
