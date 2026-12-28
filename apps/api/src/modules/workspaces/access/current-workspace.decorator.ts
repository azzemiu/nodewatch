import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/decorators/current-user.decorator.js';
import type { WorkspaceAccess } from './workspace-access.service.js';

export interface WorkspaceRequest extends AuthenticatedRequest {
  workspace?: WorkspaceAccess;
}

/** Injects the `WorkspaceAccess` that the guard has checked. Never read the ID from the path. */
export const CurrentWorkspace = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { workspace } = context.switchToHttp().getRequest<WorkspaceRequest>();
  if (!workspace) throw new Error('CurrentWorkspace needs an endpoint with RequirePermission');
  return workspace;
});
