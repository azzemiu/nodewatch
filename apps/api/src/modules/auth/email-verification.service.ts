import { Injectable } from '@nestjs/common';
import { BackgroundTasksService } from '../../common/background/background-tasks.service.js';
import { UsersService } from '../users/users.service.js';
import { invalidEmailToken } from './errors.js';
import { AccountEmailService, type Recipient } from './services/account-email.service.js';
import { EmailTokenService } from './services/email-token.service.js';

const PURPOSE = 'verifyEmail';

/** Confirms that an address belongs to the owner of the account. */
@Injectable()
export class EmailVerificationService {
  constructor(
    private readonly users: UsersService,
    private readonly tokens: EmailTokenService,
    private readonly emails: AccountEmailService,
    private readonly background: BackgroundTasksService,
  ) {}

  /** Returns at once. The response time must not show whether a message is sent. */
  sendTo(user: Recipient & { id: string; emailVerifiedAt: Date | null }): void {
    this.background.run('verification email', async () => {
      const token = await this.users.withLock(user.id, (tx) =>
        this.tokens.issue(PURPOSE, user.id, tx),
      );
      if (token) await this.emails.sendVerification(user, token);
    });
  }

  /**
   * Sends a signed-in user another link, also after the address was verified. Using it renews the
   * proof that the mailbox still belongs to them. The verification itself never ends.
   */
  async reconfirm(userId: string): Promise<void> {
    this.sendTo(await this.users.getProfile(userId));
  }

  async resend(email: string): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (user && !user.emailVerifiedAt) this.sendTo(user);
  }

  async verify(token: string): Promise<void> {
    const userId = await this.tokens.findUserId(PURPOSE, token);
    if (!userId) throw invalidEmailToken();
    const isVerified = await this.users.withLock(userId, async (tx) => {
      if (!(await this.tokens.consume(PURPOSE, userId, token, tx))) return false;
      await this.users.markEmailVerified(userId, tx);
      return true;
    });
    if (!isVerified) throw invalidEmailToken();
  }
}
