import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { WorkspacePermission } from '@nodewatch/shared';
import type { WorkspaceRequest } from './current-workspace.decorator.js';
import { PERMISSION_METADATA } from './require-permission.decorator.js';
import { WorkspaceAccessService } from './workspace-access.service.js';

/**
 * Checks the membership and the permission for every endpoint below a workspace. It runs after
 * the `AccessTokenGuard`. `WorkspaceRoutesCheck` finds endpoints without a permission at the
 * start. If one gets here anyway, it is refused.
 */
@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: WorkspaceAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<WorkspaceRequest>();
    const permission = this.reflector.getAllAndOverride<WorkspacePermission | undefined>(
      PERMISSION_METADATA,
      [context.getHandler(), context.getClass()],
    );
    const { workspaceId } = request.params;
    if (permission === undefined && workspaceId === undefined) return true;
    if (permission === undefined || typeof workspaceId !== 'string' || !request.user) {
      throw new Error('A workspace endpoint needs a permission, a workspace ID and a user');
    }
    request.workspace = await this.access.require(workspaceId, request.user.id, permission);
    return true;
  }
}
