import type { WorkspaceRole } from '@nodewatch/shared';
import { hasPermission } from './workspace-permissions.js';

/**
 * Whether somebody may manage members with this role. Check the current and the new role of a
 * member. Nobody manages an owner, because ownership changes only by a transfer.
 */
export function canManageRole(actor: WorkspaceRole, role: WorkspaceRole): boolean {
  switch (role) {
    case 'OWNER':
      return false;
    case 'ADMIN':
      return hasPermission(actor, 'admins:manage');
    case 'MEMBER':
    case 'VIEWER':
      return hasPermission(actor, 'members:manage');
  }
}
