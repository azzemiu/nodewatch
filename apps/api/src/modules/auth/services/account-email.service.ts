import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../../config/app-config.js';
import { MailService } from '../../mail/mail.service.js';
import { passwordChanged } from '../../mail/templates/password-changed.js';
import { resetPassword } from '../../mail/templates/reset-password.js';
import { verifyEmail } from '../../mail/templates/verify-email.js';

export interface Recipient {
  email: string;
  firstName: string;
}

/** Chooses the template and builds the link for each message about an account. */
@Injectable()
export class AccountEmailService {
  private readonly appUrl: string;
  private readonly verificationTtl: number;
  private readonly resetTtl: number;

  constructor(
    private readonly mail: MailService,
    { appUrl, auth }: AppConfig,
  ) {
    this.appUrl = appUrl;
    this.verificationTtl = auth.emailVerificationTtlSeconds;
    this.resetTtl = auth.passwordResetTtlSeconds;
  }

  async sendVerification({ email, firstName }: Recipient, token: string): Promise<void> {
    const url = this.link('/verify-email', token);
    await this.mail.send(email, verifyEmail({ firstName, url, ttlSeconds: this.verificationTtl }));
  }

  async sendPasswordReset({ email, firstName }: Recipient, token: string): Promise<void> {
    const url = this.link('/reset-password', token);
    await this.mail.send(email, resetPassword({ firstName, url, ttlSeconds: this.resetTtl }));
  }

  async sendPasswordChanged({ email, firstName }: Recipient, changedAt: Date): Promise<void> {
    const url = this.link('/forgot-password');
    await this.mail.send(email, passwordChanged({ firstName, url, changedAt }));
  }

  /** Uses the configured address only. Request headers could point to another site. */
  private link(path: string, token?: string): string {
    const url = new URL(path, this.appUrl);
    if (token) url.searchParams.set('token', token);
    return url.href;
  }
}
