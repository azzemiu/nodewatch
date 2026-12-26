import { HttpStatus, Injectable } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import { BackgroundTasksService } from '../../common/background/background-tasks.service.js';
import { ApiException } from '../../common/errors/api-exception.js';
import { UsersService } from '../users/users.service.js';
import { invalidCurrentPassword, invalidEmailToken } from './errors.js';
import { AccountEmailService } from './services/account-email.service.js';
import { EmailTokenService } from './services/email-token.service.js';
import { PasswordService } from './services/password.service.js';
import { SessionService } from './services/session.service.js';

const PURPOSE = 'resetPassword';

/** Recovers forgotten passwords and changes known ones. */
@Injectable()
export class PasswordManagementService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly tokens: EmailTokenService,
    private readonly emails: AccountEmailService,
    private readonly background: BackgroundTasksService,
  ) {}

  /** Sends a link if the account exists. The caller cannot tell the difference. */
  async requestReset(email: string): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (!user) return;
    this.background.run('password reset email', async () => {
      const token = await this.users.withLock(user.id, (tx) =>
        this.tokens.issue(PURPOSE, user.id, tx),
      );
      if (token) await this.emails.sendPasswordReset(user, token);
    });
  }

  async reset(token: string, newPassword: string): Promise<void> {
    // Before the expensive hashing, so that invented tokens cost little.
    const userId = await this.tokens.findUserId(PURPOSE, token);
    if (!userId) throw invalidEmailToken();
    const passwordHash = await this.passwords.hash(newPassword);
    const isReset = await this.users.withLock(userId, async (tx) => {
      if (!(await this.tokens.consume(PURPOSE, userId, token, tx))) return false;
      await this.replacePassword(userId, passwordHash, tx);
      return true;
    });
    if (!isReset) throw invalidEmailToken();
    this.notify(userId);
  }

  async change(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const currentHash = await this.users.findPasswordHash(userId);
    if (!(await this.passwords.verify(currentHash, currentPassword))) {
      throw invalidCurrentPassword();
    }
    if (newPassword === currentPassword) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'PASSWORD_UNCHANGED',
        'The new password must be different from the current one',
      );
    }
    const passwordHash = await this.passwords.hash(newPassword);
    const isChanged = await this.users.withLock(userId, async (tx) => {
      // Another request may have replaced the password that was checked above.
      if ((await this.users.findPasswordHash(userId, tx)) !== currentHash) return false;
      await this.tokens.revokeAll(PURPOSE, userId, tx);
      await this.replacePassword(userId, passwordHash, tx);
      return true;
    });
    if (!isChanged) throw invalidCurrentPassword();
    this.notify(userId);
  }

  /** Ends all sessions as well, because someone else may have used the old password. */
  private async replacePassword(userId: string, passwordHash: string, tx: DatabaseTransaction) {
    await this.users.setPassword(userId, passwordHash, tx);
    await this.sessions.revokeAll(userId, tx);
  }

  private notify(userId: string): void {
    const changedAt = new Date();
    this.background.run('password changed email', async () => {
      await this.emails.sendPasswordChanged(await this.users.getProfile(userId), changedAt);
    });
  }
}
