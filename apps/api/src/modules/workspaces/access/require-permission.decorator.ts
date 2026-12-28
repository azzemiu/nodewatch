import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiParam } from '@nestjs/swagger';
import type { WorkspacePermission } from '@nodewatch/shared';
import { ApiErrors } from '../../../common/openapi/api-errors.decorator.js';

export const PERMISSION_METADATA = 'workspace-permission';

/**
 * States what a member needs for an endpoint below `/workspaces/:workspaceId`. Each of these
 * endpoints must have it, or the API does not start.
 */
export function RequirePermission(permission: WorkspacePermission) {
  return applyDecorators(
    SetMetadata(PERMISSION_METADATA, permission),
    ApiParam({ name: 'workspaceId', format: 'uuid' }),
    ApiErrors({
      403: `The role of the user does not allow this. It needs the permission ${permission}`,
      404: 'The workspace does not exist, is deleted, or the user is not a member',
    }),
  );
}
