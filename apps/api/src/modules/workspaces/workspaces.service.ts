import { Injectable, Logger } from '@nestjs/common';
import { permissionsOf, restorableUntil } from '@nodewatch/domain';
import type { WorkspaceRole } from '@nodewatch/shared';
import { DatabaseService } from '../../database/database.service.js';
import { ReauthenticationService } from '../auth/services/reauthentication.service.js';
import {
  type WorkspaceReference,
  WorkspaceAccessService,
} from './access/workspace-access.service.js';
import { confirmationMismatch } from './errors.js';
import { InvitationsService } from './invitations/invitations.service.js';
import type { DeletedWorkspaceDto, DeleteWorkspaceDto, WorkspaceDto } from './workspace.dto.js';
import { WorkspaceEventsService } from './workspace-events.service.js';

interface WorkspaceFields {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

const FIELDS = { id: true, name: true, createdAt: true, updatedAt: true } as const;

/** Lists the fields one by one, so that new columns never reach a response by accident. */
export function describeWorkspace(
  { id, name, createdAt, updatedAt }: WorkspaceFields,
  role: WorkspaceRole,
): WorkspaceDto {
  return { id, name, role, permissions: permissionsOf(role), createdAt, updatedAt };
}

@Injectable()
export class WorkspacesService {
  private readonly logger = new Logger(WorkspacesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly events: WorkspaceEventsService,
    private readonly access: WorkspaceAccessService,
    private readonly reauthentication: ReauthenticationService,
    private readonly invitations: InvitationsService,
  ) {}

  /** Creates the workspace, its owner and the first event together, or nothing at all. */
  async create(userId: string, name: string): Promise<WorkspaceDto> {
    const role = 'OWNER';
    const workspace = await this.database.transaction(async (tx) => {
      const created = await tx.workspace.create({
        data: { name, memberships: { create: { userId, role } } },
        select: FIELDS,
      });
      await this.events.record(
        {
          type: 'WORKSPACE_CREATED',
          workspaceId: created.id,
          actorId: userId,
          metadata: { name },
        },
        tx,
      );
      return created;
    });
    this.logger.log('Workspace created', { workspaceId: workspace.id, userId });
    return describeWorkspace(workspace, role);
  }

  /** The active workspaces of a user by name. The ID decides between equal names. */
  async list(userId: string): Promise<WorkspaceDto[]> {
    const memberships = await this.database.client.membership.findMany({
      where: { userId, workspace: { deletedAt: null } },
      select: { role: true, workspace: { select: FIELDS } },
      orderBy: [{ workspace: { name: 'asc' } }, { workspaceId: 'asc' }],
    });
    return memberships.map(({ role, workspace }) => describeWorkspace(workspace, role));
  }

  /** Records nothing when the name stays the same. */
  async rename(workspace: WorkspaceReference, name: string): Promise<WorkspaceDto> {
    const { workspaceId, userId } = workspace;
    return this.access.withLock(workspace, 'workspace:manage', async (tx, access) => {
      const { role, name: previousName } = access;
      if (name === previousName) return describeWorkspace({ id: workspaceId, ...access }, role);
      const updated = await tx.workspace.update({
        where: { id: workspaceId },
        data: { name },
        select: FIELDS,
      });
      await this.events.record(
        {
          type: 'WORKSPACE_UPDATED',
          workspaceId,
          actorId: userId,
          metadata: { previousName, name },
        },
        tx,
      );
      return describeWorkspace(updated, role);
    });
  }

  /**
   * Hides the workspace from everybody and revokes its invitations. Nothing else changes, so that
   * `WorkspaceRecoveryService` can bring it back.
   */
  async delete(
    workspace: WorkspaceReference,
    { workspaceName, currentPassword }: DeleteWorkspaceDto,
  ): Promise<DeletedWorkspaceDto> {
    const { workspaceId, userId } = workspace;
    const deleted = await this.reauthentication.withPassword(
      userId,
      currentPassword,
      async (tx) => {
        const { name } = await this.access.lock(workspace, 'workspace:delete', tx);
        if (workspaceName !== name) throw confirmationMismatch();
        const deletedAt = new Date();
        await tx.workspace.update({ where: { id: workspaceId }, data: { deletedAt } });
        await this.invitations.revokeAll({ workspaceId, actorId: userId }, tx);
        await this.events.record(
          { type: 'WORKSPACE_DELETED', workspaceId, actorId: userId, metadata: {} },
          tx,
        );
        return { id: workspaceId, name, deletedAt, restorableUntil: restorableUntil(deletedAt) };
      },
    );
    this.logger.log('Workspace deleted', { workspaceId, userId });
    return deleted;
  }
}
