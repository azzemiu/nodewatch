import { Injectable } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import { hasPermission } from '@nodewatch/domain';
import type { WorkspacePermission, WorkspaceRole } from '@nodewatch/shared';
import { parseUuid } from '../../../common/validation/uuid.js';
import { DatabaseService } from '../../../database/database.service.js';
import { permissionDenied, workspaceNotFound } from '../errors.js';
import { lockWorkspace } from './lock-workspace.js';

/** An active workspace, and the role that a user had in it at the time of the check. */
export interface WorkspaceAccess {
  workspaceId: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  role: WorkspaceRole;
}

/** A user in a workspace, before or after a check. */
export type WorkspaceReference = Pick<WorkspaceAccess, 'workspaceId' | 'userId'>;

/**
 * Decides whether a user may do something in a workspace. Everything that acts for a user has
 * to ask it: HTTP requests through the guard, and other entry points directly.
 */
@Injectable()
export class WorkspaceAccessService {
  constructor(private readonly database: DatabaseService) {}

  /** @throws {ApiException} when the user is not a member or lacks the permission. */
  async require(
    workspaceId: string,
    userId: string,
    permission: WorkspacePermission,
    db: DatabaseTransaction = this.database.client,
  ): Promise<WorkspaceAccess> {
    if (!parseUuid(workspaceId)) throw workspaceNotFound();
    // Written in SQL, because it runs with every request and Prisma would send two queries.
    const [access] = await db.$queryRaw<WorkspaceAccess[]>`
      SELECT w.id AS "workspaceId", w.name, w."createdAt", w."updatedAt", m."userId", m.role::text AS role
      FROM "Membership" m JOIN "Workspace" w ON w.id = m."workspaceId"
      WHERE m."workspaceId" = ${workspaceId}::uuid AND m."userId" = ${userId}::uuid
        AND w."deletedAt" IS NULL`;
    if (!access) throw workspaceNotFound();
    if (!hasPermission(access.role, permission)) throw permissionDenied();
    return access;
  }

  /**
   * Runs a transaction that has the members and the state of a workspace to itself, and checks
   * the user again within it, because the role may have changed since the guard. Use it for all
   * changes of members, roles, invitations and the workspace. It does not block work on tasks
   * or assets. Lock an account before a workspace, and a workspace before any other row.
   */
  withLock<Result>(
    workspace: WorkspaceReference,
    permission: WorkspacePermission,
    work: (tx: DatabaseTransaction, access: WorkspaceAccess) => Promise<Result>,
  ): Promise<Result> {
    return this.database.transaction(async (tx) =>
      work(tx, await this.lock(workspace, permission, tx)),
    );
  }

  /** Does the same in a transaction that exists already, because it has locked an account. */
  async lock(
    { workspaceId, userId }: WorkspaceReference,
    permission: WorkspacePermission,
    tx: DatabaseTransaction,
  ): Promise<WorkspaceAccess> {
    await lockWorkspace(workspaceId, tx);
    return this.require(workspaceId, userId, permission, tx);
  }

  /**
   * Takes the same lock for a person who is not a member yet. The caller has to check their right
   * in another way, such as an invitation. Returns undefined when the workspace is deleted.
   */
  async lockForInvited(
    workspaceId: string,
    tx: DatabaseTransaction,
  ): Promise<{ id: string; name: string; createdAt: Date; updatedAt: Date } | undefined> {
    await lockWorkspace(workspaceId, tx);
    const workspace = await tx.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      select: { id: true, name: true, createdAt: true, updatedAt: true },
    });
    return workspace ?? undefined;
  }
}
