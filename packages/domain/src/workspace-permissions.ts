import type { WorkspacePermission, WorkspaceRole } from '@nodewatch/shared';

const VIEWER = ['workspace:view'] as const satisfies WorkspacePermission[];

const MEMBER = [
  ...VIEWER,
  'assets:view-details',
  'incidents:respond',
  'tasks:write',
  'comments:write',
  'work:receive',
] as const satisfies WorkspacePermission[];

const ADMIN = [
  ...MEMBER,
  'workspace:manage',
  'members:view-emails',
  'members:manage',
  'assets:manage',
  'monitors:manage',
  'comments:moderate',
] as const satisfies WorkspacePermission[];

const OWNER = [
  ...ADMIN,
  'admins:manage',
  'ownership:transfer',
  'workspace:delete',
] as const satisfies WorkspacePermission[];

/** The only place that decides what a role may do. Each role includes the one below it. */
const PERMISSIONS: Record<WorkspaceRole, readonly WorkspacePermission[]> = {
  OWNER,
  ADMIN,
  MEMBER,
  VIEWER,
};

/** Everything that is not listed is forbidden. */
export function hasPermission(role: WorkspaceRole, permission: WorkspacePermission): boolean {
  return PERMISSIONS[role].includes(permission);
}

export function permissionsOf(role: WorkspaceRole): WorkspacePermission[] {
  return [...PERMISSIONS[role]];
}
