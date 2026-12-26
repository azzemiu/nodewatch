import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '@nodewatch/db';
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

/** Reads and writes accounts. Password hashes leave it only through `findForLogin`. */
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

  getProfile(id: string): Promise<UserProfile> {
    return this.database.client.user.findUniqueOrThrow({ where: { id }, select: PROFILE });
  }
}
