import { type BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';

const SHUTDOWN_WAIT_MS = 10_000;

/**
 * Runs work that a response must not wait for, because its duration would reveal something
 * or annoy the user. Tasks live in memory only and are lost when the process crashes.
 */
@Injectable()
export class BackgroundTasksService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(BackgroundTasksService.name);
  private readonly running = new Set<Promise<void>>();

  run(name: string, task: () => Promise<void>): void {
    const running = task()
      .catch((error: unknown) => {
        const detail = error instanceof Error ? error.stack : 'A non-error value was thrown';
        this.logger.error('Background task failed', { task: name, detail });
      })
      .finally(() => this.running.delete(running));
    this.running.add(running);
  }

  /** Resolves when the current tasks have finished. */
  async idle(): Promise<void> {
    await Promise.all(this.running);
  }

  /** Gives tasks some time to finish while the database is still connected. */
  async beforeApplicationShutdown(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
    });
    await Promise.race([this.idle(), timeout]);
    clearTimeout(timer);
    if (this.running.size > 0) {
      this.logger.warn('Background tasks abandoned', { count: this.running.size });
    }
  }
}
