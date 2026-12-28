import { Injectable, Logger } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import { isRestorable, restorableSince, restorableUntil } from '@nodewatch/domain';
import { parseUuid } from '../../common/validation/uuid.js';
import { DatabaseService } from '../../database/database.service.js';
import { ReauthenticationService } from '../auth/services/reauthentication.service.js';
import { lockWorkspace } from './access/lock-workspace.js';
import { recoveryPeriodOver, workspaceNotFound } from './errors.js';
import type { DeletedWorkspaceDto, WorkspaceDto } from './workspace.dto.js';
import { WorkspaceEventsService } from './workspace-events.service.js';
import { describeWorkspace } from './workspaces.service.js';

/**
 * The only code that finds deleted workspaces for a user. `WorkspaceAccessService` never does,
 * so a deleted workspace cannot be used by accident. Everything here is limited to the owner,
 * who cannot change while the workspace is deleted.
 */
@Injectable()
export class WorkspaceRecoveryService {
  private readonly logger = new Logger(WorkspaceRecoveryService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly events: WorkspaceEventsService,
    private readonly reauthentication: ReauthenticationService,
  ) {}

  /** The workspaces that the user can still restore, the latest deletion first. */
  async list(userId: string): Promise<DeletedWorkspaceDto[]> {
    const workspaces = await this.database.client.workspace.findMany({
      where: {
        memberships: { some: { userId, role: 'OWNER' } },
        deletedAt: { gt: restorableSince(new Date()) },
      },
      select: { id: true, name: true, deletedAt: true },
      orderBy: [{ deletedAt: 'desc' }, { id: 'asc' }],
    });
    return workspaces.flatMap(({ id, name, deletedAt }) =>
      deletedAt ? [{ id, name, deletedAt, restorableUntil: restorableUntil(deletedAt) }] : [],
    );
  }

  /**
   * Memberships and content were never changed, so they are valid again at once. Invitations end
   * with the deletion and stay revoked.
   */
  async restore(id: string, userId: string, currentPassword: string): Promise<WorkspaceDto> {
    const workspaceId = parseUuid(id);
    if (!workspaceId) throw workspaceNotFound();
    // Also keeps others from locking a workspace that is not theirs.
    await this.findDeleted(workspaceId, userId, this.database.client);

    const restored = await this.reauthentication.withPassword(
      userId,
      currentPassword,
      async (tx) => {
        await lockWorkspace(workspaceId, tx);
        // Again, because another request may have restored it while this one waited.
        const deletedAt = await this.findDeleted(workspaceId, userId, tx);
        if (!isRestorable(deletedAt, new Date())) throw recoveryPeriodOver();
        const workspace = await tx.workspace.update({
          where: { id: workspaceId },
          data: { deletedAt: null },
          select: { id: true, name: true, createdAt: true, updatedAt: true },
        });
        await this.events.record(
          {
            type: 'WORKSPACE_RESTORED',
            workspaceId,
            actorId: userId,
            metadata: { deletedAt: deletedAt.toISOString() },
          },
          tx,
        );
        return workspace;
      },
    );
    this.logger.log('Workspace restored', { workspaceId, userId });
    return describeWorkspace(restored, 'OWNER');
  }

  /** @throws {ApiException} the same for unknown, active and foreign workspaces. */
  private async findDeleted(
    workspaceId: string,
    userId: string,
    db: DatabaseTransaction,
  ): Promise<Date> {
    const found = await db.workspace.findFirst({
      where: {
        id: workspaceId,
        deletedAt: { not: null },
        memberships: { some: { userId, role: 'OWNER' } },
      },
      select: { deletedAt: true },
    });
    if (!found?.deletedAt) throw workspaceNotFound();
    return found.deletedAt;
  }
}
