import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { InvitableRole, InvitationDelivery } from '@nodewatch/shared';
import { BackgroundTasksService } from '../../../common/background/background-tasks.service.js';
import { digest, generateToken } from '../../../common/security/token.js';
import { AppConfig } from '../../../config/app-config.js';
import { DatabaseService } from '../../../database/database.service.js';
import { appLink } from '../../mail/app-link.js';
import { MailService, type SendResult } from '../../mail/mail.service.js';
import { workspaceInvitation } from '../../mail/templates/workspace-invitation.js';

const INTERVAL_MS = 60_000;
/** A process that works claims an email at once. */
const UNCLAIMED_AFTER_MS = 2 * 60_000;
/** Longer than all attempts and time limits of `MailService` together. */
const INTERRUPTED_AFTER_MS = 10 * 60_000;
const GIVE_UP_AFTER_MS = 60 * 60_000;
const BATCH_SIZE = 50;
/** After so many in a row, the mail server is the problem and not a recipient. */
const MAX_POSTPONED = 3;

const OPEN = { acceptedAt: null, declinedAt: null, revokedAt: null };

const DELIVERY: Record<SendResult, InvitationDelivery> = {
  sent: 'SENT',
  rejected: 'FAILED',
  // Certainly not sent, so it goes back into the queue.
  postponed: 'PENDING',
  unknown: 'UNKNOWN',
};

export interface InvitationEmail {
  workspaceId: string;
  invitationId: string;
  /** The token itself exists only here and in the message. */
  token: string;
  tokenDigest: string;
  email: string;
  role: InvitableRole;
  workspaceName: string;
  inviter: { firstName: string; lastName: string };
  expiresAt: Date;
}

/**
 * Sends invitations after the response. The invitations themselves are the queue: `PENDING` means
 * that the current email was certainly not sent, so any process can send it later. Before the
 * mail server is contacted, the state becomes `SENDING`. If the process stops then, nobody knows
 * whether the email arrived. It becomes `UNKNOWN` and is not repeated, because that could send it
 * twice and make a link invalid that the person has. A person decides whether to send it again.
 */
@Injectable()
export class InvitationDeliveryService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InvitationDeliveryService.name);
  private timer: NodeJS.Timeout | undefined;
  private isRecovering = false;
  private isStopping = false;

  constructor(
    private readonly mail: MailService,
    private readonly database: DatabaseService,
    private readonly background: BackgroundTasksService,
    private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      this.background.run('invitation recovery', () => this.recover());
    }, INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    this.isStopping = true;
    clearInterval(this.timer);
  }

  /** Call it after the transaction. The message must not exist without the invitation. */
  send(message: InvitationEmail): void {
    this.background.run('invitation email', async () => {
      if (await this.claim(message, message.tokenDigest)) await this.transmit(message);
    });
  }

  /**
   * Finishes what this or another process has left behind. Several processes can do it at the
   * same time, because each email is claimed by one of them.
   */
  async recover(): Promise<void> {
    if (this.isRecovering) return;
    this.isRecovering = true;
    try {
      await this.closeAbandoned();
      let postponed = 0;
      for (const message of await this.findUnsent()) {
        if (this.isStopping) return;
        // The token of the lost email is unknown, so it gets a new one. Nobody has the old link.
        const token = generateToken();
        const renewed = { ...message, token, tokenDigest: digest(token) };
        if (!(await this.claim(renewed, message.tokenDigest))) continue;
        postponed = (await this.transmit(renewed)) === 'postponed' ? postponed + 1 : 0;
        if (postponed >= MAX_POSTPONED) return;
      }
    } finally {
      this.isRecovering = false;
    }
  }

  private async closeAbandoned(): Promise<void> {
    const now = Date.now();
    const deliveryChangedAt = new Date(now);
    const { workspaceInvitation: invitations } = this.database.client;
    const interrupted = await invitations.updateMany({
      where: {
        delivery: 'SENDING',
        deliveryChangedAt: { lt: new Date(now - INTERRUPTED_AFTER_MS) },
      },
      data: { delivery: 'UNKNOWN', deliveryChangedAt },
    });
    const givenUp = await invitations.updateMany({
      where: {
        delivery: 'PENDING',
        deliveryChangedAt: { lt: new Date(now - UNCLAIMED_AFTER_MS) },
        OR: [
          { lastSentAt: { lt: new Date(now - GIVE_UP_AFTER_MS) } },
          { expiresAt: { lte: new Date(now) } },
          { acceptedAt: { not: null } },
          { declinedAt: { not: null } },
          { revokedAt: { not: null } },
        ],
      },
      data: { delivery: 'FAILED', deliveryChangedAt },
    });
    if (interrupted.count + givenUp.count > 0) {
      this.logger.warn('Invitation emails abandoned', {
        interrupted: interrupted.count,
        givenUp: givenUp.count,
      });
    }
  }

  /** Those that no process is about to send, the oldest first. */
  private async findUnsent(): Promise<Omit<InvitationEmail, 'token'>[]> {
    const rows = await this.database.client.workspaceInvitation.findMany({
      where: {
        delivery: 'PENDING',
        deliveryChangedAt: { lt: new Date(Date.now() - UNCLAIMED_AFTER_MS) },
        ...OPEN,
        expiresAt: { gt: new Date() },
        workspace: { deletedAt: null },
      },
      select: {
        workspaceId: true,
        id: true,
        email: true,
        role: true,
        tokenDigest: true,
        expiresAt: true,
        workspace: { select: { name: true } },
        invitedBy: { select: { firstName: true, lastName: true } },
      },
      orderBy: { deliveryChangedAt: 'asc' },
      take: BATCH_SIZE,
    });
    return rows.map(({ id, role, workspace, invitedBy, ...row }) => ({
      ...row,
      invitationId: id,
      // The database never stores OWNER for an invitation.
      role: role as InvitableRole,
      workspaceName: workspace.name,
      inviter: invitedBy,
    }));
  }

  /**
   * Returns false when somebody else sends it, or when it was replaced or closed. One statement
   * without the lock of the workspace, because the delivery is not a part of its state.
   */
  private async claim(
    { workspaceId, invitationId, tokenDigest }: InvitationEmail,
    currentDigest: string,
  ): Promise<boolean> {
    const now = new Date();
    const { count } = await this.database.client.workspaceInvitation.updateMany({
      where: {
        workspaceId,
        id: invitationId,
        tokenDigest: currentDigest,
        delivery: 'PENDING',
        ...OPEN,
        expiresAt: { gt: now },
      },
      data: { tokenDigest, delivery: 'SENDING', deliveryChangedAt: now },
    });
    return count === 1;
  }

  private async transmit(message: InvitationEmail): Promise<SendResult> {
    const { workspaceId, invitationId, token, tokenDigest, ...content } = message;
    const url = appLink(this.config.appUrl, '/invite', token);
    const result = await this.mail.send(content.email, workspaceInvitation({ ...content, url }), {
      repeatUnknown: false,
    });
    if (result !== 'sent') {
      this.logger.warn('Invitation not delivered', { workspaceId, invitationId, result });
    }
    await this.database.client.workspaceInvitation.updateMany({
      where: {
        workspaceId,
        id: invitationId,
        // Leaves out a result that arrives after a newer email was requested.
        tokenDigest,
        // A late result is better than none.
        delivery: { in: ['SENDING', 'UNKNOWN'] },
      },
      data: { delivery: DELIVERY[result], deliveryChangedAt: new Date() },
    });
    return result;
  }
}
