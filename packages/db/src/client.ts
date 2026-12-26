import { PrismaPg } from '@prisma/adapter-pg';
import { type Prisma, PrismaClient } from './generated/prisma/client.js';

export type DatabaseClient = PrismaClient;
/** The client inside `$transaction`. */
export type DatabaseTransaction = Prisma.TransactionClient;

export interface DatabaseOptions {
  connectionString: string;
  /** Largest number of open connections. */
  poolMax: number;
  /** Time to wait for a connection, including the wait for a free one in the pool. */
  connectionTimeoutMs: number;
  /** Time after which an unused connection is closed. */
  idleTimeoutMs: number;
  /** Time after which PostgreSQL cancels a statement. */
  statementTimeoutMs: number;
  /** Receives errors of idle connections, for example after a server restart. */
  onConnectionError: (error: Error) => void;
}

/** Extra time for the server to report a cancelled statement before the client gives up. */
const QUERY_TIMEOUT_MARGIN_MS = 1000;

/**
 * Creates a client with its own connection pool. Create one per process and call
 * `$disconnect` on shutdown. Connections are opened on first use.
 */
export function createDatabaseClient(options: DatabaseOptions): DatabaseClient {
  const adapter = new PrismaPg(
    {
      connectionString: options.connectionString,
      application_name: 'nodewatch',
      max: options.poolMax,
      connectionTimeoutMillis: options.connectionTimeoutMs,
      idleTimeoutMillis: options.idleTimeoutMs,
      statement_timeout: options.statementTimeoutMs,
      // Covers servers that stop answering, where statement_timeout cannot help.
      query_timeout: options.statementTimeoutMs + QUERY_TIMEOUT_MARGIN_MS,
    },
    { onPoolError: options.onConnectionError, onConnectionError: options.onConnectionError },
  );
  // Errors are reported by the caller. Prisma's own messages can contain query details.
  return new PrismaClient({ adapter, log: [], errorFormat: 'minimal' });
}
