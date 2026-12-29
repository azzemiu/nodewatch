import { Injectable, Logger } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import { canManageRole, hasPermission } from '@nodewatch/domain';
import type { ResponsibilityReason, UnassignedWork, WorkspaceRole } from '@nodewatch/shared';
import { parseUuid } from '../../../common/validation/uuid.js';
import { ReauthenticationService } from '../../auth/services/reauthentication.service.js';
import {
  WorkspaceAccessService,
  type WorkspaceReference,
} from '../access/workspace-access.service.js';
import {
  confirmationMismatch,
  memberNotFound,
  memberNotVerified,
  ownerCannotLeave,
  ownerIsOnlyMember,
  ownMembership,
  permissionDenied,
} from '../errors.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import type { WorkspaceDto } from '../workspace.dto.js';
import { WorkspaceEventsService } from '../workspace-events.service.js';
import { describeWorkspace } from '../workspaces.service.js';
import type { MemberRoleChangeDto, TransferOwnershipDto } from './member.dto.js';
import { MemberDirectoryService } from './member-directory.service.js';

const NO_WORK: UnassignedWork = { unassignedTasks: 0, assetsWithoutOwner: 0 };

/**
 * Changes who belongs to a workspace and in which role. Each change locks the workspace, checks
 * the role of the acting person again, and saves its event in the same transaction.
 */
@Injectable()
export class MembersService {
  private readonly logger = new Logger(MembersService.name);

  constructor(
    private readonly access: WorkspaceAccessService,
    private readonly directory: MemberDirectoryService,
    private readonly events: WorkspaceEventsService,
    private readonly reauthentication: ReauthenticationService,
    private readonly invitations: InvitationsService,
  ) {}

  /** Records nothing when the role stays the same. */
  async changeRole(
    workspace: WorkspaceReference,
    userId: string,
    role: Exclude<WorkspaceRole, 'OWNER'>,
  ): Promise<MemberRoleChangeDto> {
    const { workspaceId, userId: actorId } = workspace;
    const memberId = parseUuid(userId);
    if (!memberId) throw memberNotFound();
    return this.access.withLock(workspace, 'members:manage', async (tx, access) => {
      if (memberId === actorId) throw ownMembership('You cannot change your own role');
      const previousRole = await this.lockMember(workspaceId, memberId, tx);
      if (!canManageRole(access.role, previousRole) || !canManageRole(access.role, role)) {
        throw permissionDenied();
      }
      let work = NO_WORK;
      if (role !== previousRole) {
        if (!hasPermission(role, 'work:receive')) {
          work = await this.unassign(
            { workspaceId, actorId, memberId },
            'MEMBER_BECAME_VIEWER',
            tx,
          );
        }
        await tx.membership.update({
          where: { workspaceId_userId: { workspaceId, userId: memberId } },
          data: { role },
        });
        await this.invitations.revokeUnauthorized({ workspaceId, actorId, memberId, role }, tx);
        await this.events.record(
          {
            type: 'MEMBER_ROLE_CHANGED',
            workspaceId,
            actorId,
            memberId,
            metadata: { previousRole, role, ...work },
          },
          tx,
        );
      }
      return { ...(await this.directory.get(access, memberId, tx)), ...work };
    });
  }

  async remove(workspace: WorkspaceReference, userId: string): Promise<UnassignedWork> {
    const { workspaceId, userId: actorId } = workspace;
    const memberId = parseUuid(userId);
    if (!memberId) throw memberNotFound();
    return this.access.withLock(workspace, 'members:manage', async (tx, access) => {
      if (memberId === actorId) throw ownMembership('You cannot remove yourself. Leave instead');
      const previousRole = await this.lockMember(workspaceId, memberId, tx);
      if (!canManageRole(access.role, previousRole)) throw permissionDenied();
      return this.end('MEMBER_REMOVED', { workspaceId, actorId, memberId, previousRole }, tx);
    });
  }

  async leave(workspace: WorkspaceReference): Promise<void> {
    const { workspaceId, userId } = workspace;
    await this.access.withLock(workspace, 'workspace:view', async (tx, { role }) => {
      if (role === 'OWNER') {
        const others = await tx.membership.findFirst({
          where: { workspaceId, userId: { not: userId } },
          select: { userId: true },
        });
        throw others ? ownerCannotLeave() : ownerIsOnlyMember();
      }
      await this.lockMember(workspaceId, userId, tx);
      const change = { workspaceId, actorId: userId, memberId: userId, previousRole: role };
      await this.end('MEMBER_LEFT', change, tx);
    });
  }

  /** Makes another member the owner. The previous owner stays as an admin. */
  async transferOwnership(
    workspace: WorkspaceReference,
    { userId: memberId, workspaceName, currentPassword }: TransferOwnershipDto,
  ): Promise<WorkspaceDto> {
    const { workspaceId, userId: actorId } = workspace;
    const previousOwnerRole = 'ADMIN';
    const result = await this.reauthentication.withPassword(
      actorId,
      currentPassword,
      async (tx) => {
        const access = await this.access.lock(workspace, 'ownership:transfer', tx);
        if (workspaceName !== access.name) throw confirmationMismatch();
        if (memberId === actorId) throw ownMembership('You already own this workspace');
        const previousRole = await this.lockMember(workspaceId, memberId, tx);
        const isVerified = await tx.user.count({
          where: { id: memberId, emailVerifiedAt: { not: null } },
        });
        if (!isVerified) throw memberNotVerified();

        // In this order, because the database never allows two owners. It checks at the end of
        // the transaction that there is one.
        for (const [userId, role] of [
          [actorId, previousOwnerRole],
          [memberId, 'OWNER'],
        ] as const) {
          await tx.membership.update({
            where: { workspaceId_userId: { workspaceId, userId } },
            data: { role },
          });
        }
        await this.invitations.revokeUnauthorized(
          { workspaceId, actorId, memberId: actorId, role: previousOwnerRole },
          tx,
        );
        await this.events.record(
          {
            type: 'OWNERSHIP_TRANSFERRED',
            workspaceId,
            actorId,
            memberId,
            metadata: { previousRole, previousOwnerRole },
          },
          tx,
        );
        return describeWorkspace({ id: workspaceId, ...access }, previousOwnerRole);
      },
    );
    this.logger.log('Workspace ownership transferred', { workspaceId, actorId, memberId });
    return result;
  }

  /**
   * Returns the current role. Nobody can assign work to the member until the transaction ends,
   * because that needs a lock on the same row.
   */
  private async lockMember(
    workspaceId: string,
    memberId: string,
    tx: DatabaseTransaction,
  ): Promise<WorkspaceRole> {
    const [member] = await tx.$queryRaw<{ role: WorkspaceRole }[]>`
      SELECT role::text AS role FROM "Membership"
      WHERE "workspaceId" = ${workspaceId}::uuid AND "userId" = ${memberId}::uuid FOR UPDATE`;
    if (!member) throw memberNotFound();
    return member.role;
  }

  /** Deletes a membership. The account and its sessions stay, for its other workspaces. */
  private async end(
    type: 'MEMBER_REMOVED' | 'MEMBER_LEFT',
    change: {
      workspaceId: string;
      actorId: string;
      memberId: string;
      previousRole: WorkspaceRole;
    },
    tx: DatabaseTransaction,
  ): Promise<UnassignedWork> {
    const { workspaceId, actorId, memberId, previousRole } = change;
    const work = await this.unassign(change, type, tx);
    await tx.membership.delete({
      where: { workspaceId_userId: { workspaceId, userId: memberId } },
      select: { userId: true },
    });
    await this.invitations.revokeUnauthorized({ workspaceId, actorId, memberId }, tx);
    await this.events.record(
      { type, workspaceId, actorId, memberId, metadata: { previousRole, ...work } },
      tx,
    );
    return work;
  }

  /**
   * Takes tasks and assets from a locked member. This never says who finished a task, because the
   * assignee may be somebody else. One statement decides for each task, so one that is finished
   * meanwhile is treated correctly. A new Viewer keeps finished tasks.
   *
   * Archived assets are taken as well, but are no work that somebody has to give to another person.
   * Each asset gets an event, because its own history must tell why nobody is responsible.
   */
  private async unassign(
    { workspaceId, actorId, memberId }: { workspaceId: string; actorId: string; memberId: string },
    reason: Exclude<ResponsibilityReason, 'REQUESTED'>,
    tx: DatabaseTransaction,
  ): Promise<UnassignedWork> {
    const [counted] = await tx.$queryRaw<{ unassignedTasks: number }[]>`
      WITH changed AS (
        UPDATE "Task" SET "assigneeId" = NULL
        WHERE "workspaceId" = ${workspaceId}::uuid AND "assigneeId" = ${memberId}::uuid
          AND (${reason !== 'MEMBER_BECAME_VIEWER'} OR state <> 'DONE')
        RETURNING state
      )
      SELECT count(*) FILTER (WHERE state <> 'DONE')::int AS "unassignedTasks" FROM changed`;
    // Locked in the order of their IDs, like all changes of several assets. The time is taken after
    // waiting for the lock, and `now()` would be the start of the transaction.
    const assets = await tx.$queryRaw<{ id: string; isArchived: boolean }[]>`
      WITH taken AS (
        SELECT id FROM "Asset"
        WHERE "workspaceId" = ${workspaceId}::uuid AND "ownerId" = ${memberId}::uuid
        ORDER BY id FOR UPDATE
      )
      UPDATE "Asset" a SET "ownerId" = NULL, version = a.version + 1,
        "updatedAt" = greatest(a."updatedAt", clock_timestamp())
      FROM taken WHERE a."workspaceId" = ${workspaceId}::uuid AND a.id = taken.id
      RETURNING a.id, a."archivedAt" IS NOT NULL AS "isArchived"`;
    await this.events.record(
      assets.map(({ id }) => ({
        type: 'ASSET_RESPONSIBLE_CHANGED',
        workspaceId,
        actorId,
        assetId: id,
        metadata: { previousId: memberId, responsibleId: null, reason },
      })),
      tx,
    );
    return {
      unassignedTasks: counted?.unassignedTasks ?? 0,
      assetsWithoutOwner: assets.filter(({ isArchived }) => !isArchived).length,
    };
  }
}
