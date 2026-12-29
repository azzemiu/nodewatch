/** Contracts of workspaces and of the access to them. */

/** From the most to the least powerful. Every workspace has exactly one owner. */
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

/**
 * What a role can allow. Every member may also leave and manage their own notifications,
 * which needs no permission.
 */
export type WorkspacePermission =
  /**
   * See assets without their technical details, checks, incidents, tasks, comments, and the names
   * and roles of members.
   */
  | 'workspace:view'
  /** Rename the workspace and change its settings. */
  | 'workspace:manage'
  /** Delete the workspace and bring it back. */
  | 'workspace:delete'
  | 'ownership:transfer'
  /** See the email addresses of other members. */
  | 'members:view-emails'
  /** Invite, change and remove members and viewers. */
  | 'members:manage'
  /** Appoint, demote and remove admins. */
  | 'admins:manage'
  /** See addresses, serial numbers, specifications, places, tags and relationships of assets. */
  | 'assets:view-details'
  | 'assets:manage'
  | 'monitors:manage'
  /** Acknowledge and resolve incidents. */
  | 'incidents:respond'
  | 'tasks:write'
  /** Write comments, and edit and delete own ones. */
  | 'comments:write'
  /** Delete comments of others. */
  | 'comments:moderate'
  /** Be the assignee of a task or the owner of an asset. */
  | 'work:receive';

export interface CreateWorkspaceRequest {
  name: string;
}

export interface WorkspaceResponse<Timestamp = string> {
  id: string;
  name: string;
  /** The role of the user who asks. */
  role: WorkspaceRole;
  /** What this role allows. Use it to show or hide controls. The API checks every request. */
  permissions: WorkspacePermission[];
  createdAt: Timestamp;
  /** The latest change of the workspace itself, not of its members or content. */
  updatedAt: Timestamp;
}

export interface UpdateWorkspaceRequest {
  name: string;
}

/** Changes that are hard to undo need the name of the workspace and the password of the user. */
export interface WorkspaceConfirmation {
  workspaceName: string;
  /** Used exactly as entered. */
  currentPassword: string;
}

export type DeleteWorkspaceRequest = WorkspaceConfirmation;

export interface TransferOwnershipRequest extends WorkspaceConfirmation {
  /** The account that becomes the owner. It must already be a member. */
  userId: string;
}

export type RestoreWorkspaceRequest = Pick<WorkspaceConfirmation, 'currentPassword'>;

/** Only the owner can see a deleted workspace, and only while it can be restored. */
export interface DeletedWorkspaceResponse<Timestamp = string> {
  id: string;
  name: string;
  deletedAt: Timestamp;
  restorableUntil: Timestamp;
}

export interface MemberResponse<Timestamp = string> {
  userId: string;
  firstName: string;
  lastName: string;
  /** Null unless it is the own address or the user has `members:view-emails`. */
  email: string | null;
  role: WorkspaceRole;
  joinedAt: Timestamp;
}

export interface MemberListResponse<Timestamp = string> {
  items: MemberResponse<Timestamp>[];
  /** Send it as `cursor` to get the next page. Null on the last page. */
  nextCursor: string | null;
}

export interface ChangeMemberRoleRequest {
  /** An owner is appointed only by a transfer. */
  role: Exclude<WorkspaceRole, 'OWNER'>;
}

/** Work that has nobody any more because of a change. */
export interface UnassignedWork {
  /** Without finished tasks. */
  unassignedTasks: number;
  assetsWithoutOwner: number;
}

export interface MemberRoleChangeResponse<Timestamp = string>
  extends MemberResponse<Timestamp>, UnassignedWork {}
