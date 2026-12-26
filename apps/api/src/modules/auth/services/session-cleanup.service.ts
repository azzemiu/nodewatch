import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { SessionService } from './session.service.js';

const INTERVAL_MS = 60 * 60 * 1000;

/**
 * Deletes ended sessions every hour. This only saves space: ended sessions are rejected
 * whether or not their rows exist. Several API processes can run it at the same time.
 */
@Injectable()
export class SessionCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SessionCleanupService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly sessions: SessionService) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      const deleted = await this.sessions.deleteEnded();
      if (deleted > 0) this.logger.log('Ended sessions deleted', { deleted });
    } catch (error) {
      this.logger.warn('Session cleanup failed', {
        reason: error instanceof Error ? error.message : 'unknown',
      });
    }
  }
}
