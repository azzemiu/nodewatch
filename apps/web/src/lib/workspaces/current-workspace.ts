import type { WorkspacePermission, WorkspaceResponse, WorkspaceRole } from '@nodewatch/shared';
import { createContext, use } from 'react';

export const CurrentWorkspaceContext = createContext<WorkspaceResponse | undefined>(undefined);

/** The workspace in the address. Only for pages inside of `WorkspaceLayout`. */
export function useCurrentWorkspace() {
  const workspace = use(CurrentWorkspaceContext);
  if (!workspace) throw new Error('Pages of a workspace need the WorkspaceLayout');
  /** For showing and hiding controls. The API checks every request. */
  const may = (permission: WorkspacePermission) => workspace.permissions.includes(permission);
  /** Whether the user may invite, change and remove people with this role. Nobody manages owners. */
  const mayManage = (role: WorkspaceRole) =>
    role !== 'OWNER' && may(role === 'ADMIN' ? 'admins:manage' : 'members:manage');
  return { workspace, may, mayManage };
}
