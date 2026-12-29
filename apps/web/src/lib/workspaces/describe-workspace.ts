import type { InvitableRole, WorkspaceRole } from '@nodewatch/shared';

export const ROLE_NAMES: Record<WorkspaceRole, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MEMBER: 'Member',
  VIEWER: 'Viewer',
};

/** The roles that people can be given, and what each one means for them. */
export const ASSIGNABLE_ROLES: { id: InvitableRole; label: string; text: string }[] = [
  {
    id: 'ADMIN',
    label: ROLE_NAMES.ADMIN,
    text: 'Manages the workspace, its assets, members and invitations.',
  },
  {
    id: 'MEMBER',
    label: ROLE_NAMES.MEMBER,
    text: 'Works on incidents and tasks, and can be responsible for them.',
  },
  {
    id: 'VIEWER',
    label: ROLE_NAMES.VIEWER,
    text: 'Sees everything and changes nothing. Cannot receive tasks or assets.',
  },
];

/** What a role means, in one sentence. */
export const describeRole = (role: WorkspaceRole): string =>
  ASSIGNABLE_ROLES.find(({ id }) => id === role)?.text ??
  'Has every right in this workspace, and is the only one who can delete it.';

export const fullName = ({ firstName, lastName }: { firstName: string; lastName: string }) =>
  `${firstName} ${lastName}`;

export const WORKSPACES_PATH = '/app/workspaces';
export const NEW_WORKSPACE_PATH = '/app/workspaces/new';
export const workspacePath = (workspaceId: string) => `/w/${workspaceId}`;
export const membersPath = (workspaceId: string) => `${workspacePath(workspaceId)}/members`;
export const settingsPath = (workspaceId: string) => `${workspacePath(workspaceId)}/settings`;
export const rolesPath = (workspaceId: string) => `${settingsPath(workspaceId)}/roles`;
export const dangerZonePath = (workspaceId: string) => `${settingsPath(workspaceId)}/danger-zone`;
