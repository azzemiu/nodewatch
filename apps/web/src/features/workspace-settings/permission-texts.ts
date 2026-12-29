import type { WorkspacePermission } from '@nodewatch/shared';

interface PermissionText {
  text: string;
  permission: WorkspacePermission;
  /** What else counts, for permissions that are not enough on their own. */
  note?: string;
}

interface PermissionGroup {
  title: string;
  /** The API already knows the permissions, but there are no pages for them yet. */
  isPlanned?: boolean;
  rows: readonly PermissionText[];
}

/*
 * Words for the permissions of the API, and nothing about who has them. That is decided in
 * `packages/domain`.
 */
export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  {
    title: 'Workspace visibility',
    rows: [
      { text: 'See the workspace, its members and their roles', permission: 'workspace:view' },
      { text: 'See the email addresses of members', permission: 'members:view-emails' },
    ],
  },
  {
    title: 'Member management',
    rows: [
      { text: 'Change and remove members and viewers', permission: 'members:manage' },
      { text: 'Appoint, change and remove admins', permission: 'admins:manage' },
    ],
  },
  {
    title: 'Invitations',
    rows: [
      { text: 'Invite members and viewers', permission: 'members:manage' },
      { text: 'Invite admins', permission: 'admins:manage' },
    ],
  },
  {
    title: 'Workspace settings',
    rows: [{ text: 'Rename the workspace', permission: 'workspace:manage' }],
  },
  {
    title: 'Ownership',
    rows: [
      {
        text: 'Transfer the ownership',
        permission: 'ownership:transfer',
        note: 'To a member with a verified email address',
      },
    ],
  },
  {
    title: 'Workspace recovery',
    rows: [{ text: 'Delete and restore the workspace', permission: 'workspace:delete' }],
  },
  {
    title: 'Asset management',
    isPlanned: true,
    rows: [
      {
        text: 'See technical details of assets',
        permission: 'assets:view-details',
        note: 'Such as addresses, serial numbers and locations',
      },
      { text: 'Add, change and remove assets', permission: 'assets:manage' },
      { text: 'Be responsible for assets and tasks', permission: 'work:receive' },
    ],
  },
  {
    title: 'Monitoring',
    isPlanned: true,
    rows: [{ text: 'Set up checks', permission: 'monitors:manage' }],
  },
  {
    title: 'Incidents',
    isPlanned: true,
    rows: [{ text: 'Respond to incidents', permission: 'incidents:respond' }],
  },
  {
    title: 'Tasks',
    isPlanned: true,
    rows: [{ text: 'Create, change and assign tasks', permission: 'tasks:write' }],
  },
  {
    title: 'Comments',
    isPlanned: true,
    rows: [
      { text: 'Write comments, and change own ones', permission: 'comments:write' },
      { text: 'Delete comments of others', permission: 'comments:moderate' },
    ],
  },
];
