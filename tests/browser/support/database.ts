import { createDatabaseClient, type DatabaseClient } from '@nodewatch/db';
import { readAddress } from '../environment/addresses.js';
import { requireDisposable } from '../environment/api.js';
import { keepSecret } from './secrets.js';

/*
 * Time cannot pass faster in a test, so these functions move what is stored into the past. They
 * work only in the database of this run, and change only what the test has created.
 */

async function change(work: (database: DatabaseClient) => Promise<unknown>): Promise<void> {
  const connectionString = readAddress('database');
  requireDisposable(connectionString);
  keepSecret(new URL(connectionString).password);
  const database = createDatabaseClient({
    connectionString,
    poolMax: 1,
    connectionTimeoutMs: 5_000,
    idleTimeoutMs: 1_000,
    statementTimeoutMs: 5_000,
    onConnectionError: () => {},
  });
  try {
    await work(database);
  } finally {
    await database.$disconnect();
  }
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ago = (ms: number) => new Date(Date.now() - ms);

/** As if the latest email was requested an hour ago, so that another one is allowed. */
export const passCooldown = (id: string): Promise<void> =>
  change((database) =>
    database.workspaceInvitation.updateMany({
      where: { id },
      data: { lastSentAt: ago(60 * MINUTE) },
    }),
  );

export const expireInvitation = (id: string): Promise<void> =>
  change((database) =>
    database.workspaceInvitation.updateMany({
      where: { id },
      data: { lastSentAt: ago(8 * DAY), expiresAt: ago(DAY) },
    }),
  );

/** As after a connection to the mail server that broke at the last moment. */
export const loseDelivery = (id: string): Promise<void> =>
  change((database) =>
    database.workspaceInvitation.updateMany({ where: { id }, data: { delivery: 'UNKNOWN' } }),
  );

/** As if the address was last confirmed so many days ago. */
export const ageConfirmation = (userId: string, days: number): Promise<void> =>
  change((database) =>
    database.user.update({ where: { id: userId }, data: { emailConfirmedAt: ago(days * DAY) } }),
  );
