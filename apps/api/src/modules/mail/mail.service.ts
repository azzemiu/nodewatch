import { setTimeout as delay } from 'node:timers/promises';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { AppConfig, type MailConfig } from '../../config/app-config.js';
import { LOGO } from './branding.js';
import type { RenderedEmail } from './templates/layout.js';

/** Pauses before the second and the third attempt. */
const RETRY_DELAYS_MS = [1000, 5000];

function createSmtpTransport({ host, port, secure, requireTls, credentials }: MailConfig) {
  return createTransport({
    host,
    port,
    secure,
    requireTLS: requireTls,
    ...(credentials && { auth: { user: credentials.user, pass: credentials.password } }),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    // Messages are built from our own templates and never load files or URLs.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

/** Only codes. The text of SMTP errors can contain addresses. */
function describeFailure(error: unknown): { code?: string; responseCode?: number } {
  if (!(error instanceof Error)) return {};
  const { code, responseCode } = error as { code?: unknown; responseCode?: unknown };
  return {
    ...(typeof code === 'string' && { code }),
    ...(typeof responseCode === 'number' && { responseCode }),
  };
}

/** Delivers rendered messages over SMTP. Knows nothing about their purpose. */
@Injectable()
export class MailService implements OnApplicationShutdown {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: ReturnType<typeof createSmtpTransport>;
  private readonly from: MailConfig['from'];

  constructor({ mail }: AppConfig) {
    this.transport = createSmtpTransport(mail);
    this.from = mail.from;
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }

  /**
   * Sends a message and repeats the attempt after temporary failures. Never throws. A message
   * that cannot be delivered is logged without its recipient and content.
   */
  async send(address: string, { template, subject, html, text }: RenderedEmail): Promise<boolean> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.transport.sendMail({
          from: this.from,
          // An object is used as it is, whereas text would be parsed as a list of recipients.
          to: { name: '', address },
          subject,
          html,
          text,
          // The layout shows it. Nothing else can be attached.
          attachments: [LOGO],
          headers: { 'Auto-Submitted': 'auto-generated' },
        });
        this.logger.log('Email sent', { template, attempt });
        return true;
      } catch (error) {
        const failure = describeFailure(error);
        const pause = RETRY_DELAYS_MS[attempt - 1];
        const isPermanent = (failure.responseCode ?? 0) >= 500;
        if (isPermanent || pause === undefined) {
          this.logger.error('Email could not be delivered', { template, attempt, ...failure });
          return false;
        }
        this.logger.warn('Email attempt failed', { template, attempt, ...failure });
        await delay(pause);
      }
    }
  }
}
