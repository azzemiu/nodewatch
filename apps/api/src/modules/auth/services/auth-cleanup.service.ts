import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { EmailTokenService } from './email-token.service.js';
import { SessionService } from './session.service.js';

const INTERVAL_MS = 60 * 60 * 1000;

/**
 * Deletes ended sessions and expired email tokens every hour. This only saves space: both are
 * rejected whether or not their rows exist. Several API processes can run it at the same time.
 */
@Injectable()
export class AuthCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AuthCleanupService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly sessions: SessionService,
    private readonly tokens: EmailTokenService,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      const sessions = await this.sessions.deleteEnded();
      const tokens = await this.tokens.deleteExpired();
      if (sessions + tokens > 0) this.logger.log('Cleanup finished', { sessions, tokens });
    } catch (error) {
      this.logger.warn('Cleanup failed', {
        reason: error instanceof Error ? error.message : 'unknown',
      });
    }
  }
}
