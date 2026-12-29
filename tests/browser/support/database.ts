import { createDatabaseClient, type DatabaseClient } from '@nodewatch/db';
import { readAddress } from '../environment/addresses.js';
import { requireDisposable } from '../environment/api.js';
import { keepSecret } from './secrets.js';

/*
 * Time cannot pass faster in a test, so these functions move what is stored into the past. They
 * work only in the database of this run, and change only what the test has created.
 */

async function change<T>(work: (database: DatabaseClient) => Promise<T>): Promise<T> {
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
    return await work(database);
  } finally {
    await database.$disconnect();
  }
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ago = (ms: number) => new Date(Date.now() - ms);

/** As if the latest email was requested an hour ago, so that another one is allowed. */
export const passCooldown = (id: string): Promise<unknown> =>
  change((database) =>
    database.workspaceInvitation.updateMany({
      where: { id },
      data: { lastSentAt: ago(60 * MINUTE) },
    }),
  );

export const expireInvitation = (id: string): Promise<unknown> =>
  change((database) =>
    database.workspaceInvitation.updateMany({
      where: { id },
      data: { lastSentAt: ago(8 * DAY), expiresAt: ago(DAY) },
    }),
  );

/** As after a connection to the mail server that broke at the last moment. */
export const loseDelivery = (id: string): Promise<unknown> =>
  change((database) =>
    database.workspaceInvitation.updateMany({ where: { id }, data: { delivery: 'UNKNOWN' } }),
  );

/** As if the address was last confirmed so many days ago. */
export const ageConfirmation = (userId: string, days: number): Promise<unknown> =>
  change((database) =>
    database.user.update({ where: { id: userId }, data: { emailConfirmedAt: ago(days * DAY) } }),
  );

/** An account whose address was never verified can only be a member in old data. */
export const forgetVerification = (userId: string): Promise<unknown> =>
  change((database) =>
    database.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: null, emailConfirmedAt: null },
    }),
  );

/** As if the workspace was deleted so many days ago. */
export const ageDeletion = (id: string, days: number): Promise<unknown> =>
  change((database) =>
    database.workspace.update({ where: { id }, data: { deletedAt: ago(days * DAY) } }),
  );

/** What is stored about a workspace, also after its deletion. */
export const readStored = (id: string) =>
  change(async (database) => {
    const { name, deletedAt } = await database.workspace.findUniqueOrThrow({ where: { id } });
    const members = await database.membership.findMany({ where: { workspaceId: id } });
    const invitations = await database.workspaceInvitation.findMany({ where: { workspaceId: id } });
    return {
      name,
      isDeleted: deletedAt !== null,
      roles: Object.fromEntries(members.map(({ userId, role }) => [userId, role])),
      invitations: invitations.map(({ acceptedAt, revokedAt }) =>
        acceptedAt ? 'ACCEPTED' : revokedAt ? 'REVOKED' : 'OPEN',
      ),
    };
  });

/** What is stored about an account, and how many of its sessions are active. */
export const readAccount = (id: string) =>
  change(async (database) => {
    const { firstName, lastName, email, emailVerifiedAt } = await database.user.findUniqueOrThrow({
      where: { id },
    });
    const activeSessions = await database.session.count({
      where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    const isVerified = emailVerifiedAt !== null;
    return { name: `${firstName} ${lastName}`, email, isVerified, activeSessions };
  });
