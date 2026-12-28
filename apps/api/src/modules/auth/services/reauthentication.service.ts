import { Injectable } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import { UsersService } from '../../users/users.service.js';
import { invalidCurrentPassword } from '../errors.js';
import { PasswordService } from './password.service.js';

/** Asks signed-in users for their password again before serious changes. */
@Injectable()
export class ReauthenticationService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
  ) {}

  /**
   * Runs a transaction after it has checked the password. The account stays locked, so the
   * password cannot change before the transaction ends. Limit the attempts of the endpoint
   * with `@RateLimit(['reauthenticationPerUser'])`.
   *
   * @throws {ApiException} when the password is wrong.
   */
  async withPassword<Result>(
    userId: string,
    currentPassword: string,
    work: (tx: DatabaseTransaction) => Promise<Result>,
  ): Promise<Result> {
    // Hashing is slow, so it happens before the lock.
    const hash = await this.users.findPasswordHash(userId);
    if (!(await this.passwords.verify(hash, currentPassword))) throw invalidCurrentPassword();
    return this.users.withLock(userId, async (tx) => {
      if ((await this.users.findPasswordHash(userId, tx)) !== hash) throw invalidCurrentPassword();
      return work(tx);
    });
  }
}
