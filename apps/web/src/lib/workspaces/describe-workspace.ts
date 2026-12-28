import type { WorkspaceRole } from '@nodewatch/shared';

export const ROLE_NAMES: Record<WorkspaceRole, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MEMBER: 'Member',
  VIEWER: 'Viewer',
};

export const WORKSPACES_PATH = '/app/workspaces';
export const NEW_WORKSPACE_PATH = '/app/workspaces/new';
export const workspacePath = (workspaceId: string) => `/w/${workspaceId}`;
