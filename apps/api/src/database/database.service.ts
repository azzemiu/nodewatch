import { setTimeout as delay } from 'node:timers/promises';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  createDatabaseClient,
  type DatabaseClient,
  type DatabaseTransaction,
  isTransactionConflict,
} from '@nodewatch/db';
import { AppConfig } from '../config/app-config.js';

const PING_TIMEOUT_MS = 2000;
const MAX_TRANSACTION_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 50;

/** Owns the single database client of the process and its connection pool. */
@Injectable()
export class DatabaseService implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly client: DatabaseClient;
  private readonly logger = new Logger(DatabaseService.name);
  private readonly target: string;
  private pendingPing: Promise<unknown> | undefined;

  constructor({ database }: AppConfig) {
    const { host, pathname } = new URL(database.url);
    this.target = `${host}${pathname}`;
    this.client = createDatabaseClient({
      connectionString: database.url,
      poolMax: database.poolMax,
      connectionTimeoutMs: database.connectionTimeoutMs,
      idleTimeoutMs: database.idleTimeoutMs,
      statementTimeoutMs: database.statementTimeoutMs,
      onConnectionError: (error) => {
        this.logger.warn('Database connection lost', { reason: error.message });
      },
    });
  }

  /**
   * Runs a transaction, and repeats it when PostgreSQL ended it because of a deadlock or another
   * conflict. Nothing was saved then, so repeating is safe, as long as the work changes only the
   * database. Send emails and write logs after it. No other error is repeated, because the
   * outcome could be unknown.
   */
  async transaction<Result>(work: (tx: DatabaseTransaction) => Promise<Result>): Promise<Result> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.client.$transaction(work);
      } catch (error) {
        if (!isTransactionConflict(error)) throw error;
        this.logger.warn('Transaction conflict', { attempt });
        if (attempt === MAX_TRANSACTION_ATTEMPTS) throw error;
        // Different pauses, so that the same transactions do not collide again.
        await delay(Math.random() * MAX_RETRY_DELAY_MS * attempt);
      }
    }
  }

  /** Reports the state at startup. The API starts without a database and is then not ready. */
  async onApplicationBootstrap(): Promise<void> {
    if (await this.isAvailable()) {
      this.logger.log('Database connected', { target: this.target });
    } else {
      this.logger.error('Database unavailable', { target: this.target });
    }
  }

  /** Runs after the HTTP server has closed, so requests can still finish their queries. */
  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
    this.logger.log('Database disconnected');
  }

  /** Checks connectivity within a fixed time. Never throws. */
  async isAvailable(): Promise<boolean> {
    // Simultaneous checks share one query, so they cannot use up the pool.
    this.pendingPing ??= this.client.$queryRaw`SELECT 1`.finally(() => {
      this.pendingPing = undefined;
    });
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), PING_TIMEOUT_MS);
    });
    try {
      return await Promise.race([this.pendingPing.then(() => true), timeout]);
    } catch (error) {
      this.logger.debug('Database check failed', {
        reason: error instanceof Error ? error.message : 'unknown',
      });
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
