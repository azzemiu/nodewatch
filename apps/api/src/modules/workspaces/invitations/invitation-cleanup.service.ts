import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service.js';

const INTERVAL_MS = 60 * 60 * 1000;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Deletes invitations 30 days after the end of their period, because they contain addresses of
 * people who may never have joined. The history of the workspace stays, without addresses.
 * Several API processes can run it at the same time.
 */
@Injectable()
export class InvitationCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InvitationCleanupService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly database: DatabaseService) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async run(): Promise<void> {
    try {
      const { count } = await this.database.client.workspaceInvitation.deleteMany({
        where: { expiresAt: { lt: new Date(Date.now() - RETENTION_MS) } },
      });
      if (count > 0) this.logger.log('Old invitations deleted', { count });
    } catch (error) {
      this.logger.warn('Cleanup of invitations failed', {
        reason: error instanceof Error ? error.message : 'unknown',
      });
    }
  }
}
