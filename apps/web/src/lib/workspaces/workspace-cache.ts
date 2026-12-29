import type { WorkspaceResponse } from '@nodewatch/shared';
import type { Query, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/api-error';
import { useAuth } from '@/lib/auth/use-auth';
import { forgetLastWorkspace, saveLastWorkspace } from './last-workspace';

/* What all queries and changes of workspaces have in common. */

/**
 * Data of a workspace never shares a key with another person or workspace, so an answer that
 * arrives late can only end up where it belongs. Build every key of a workspace with `one`.
 */
export const workspaceKeys = {
  list: (userId: string) => ['workspaces', userId] as const,
  one: (userId: string, workspaceId: string, ...rest: string[]) =>
    ['workspace', userId, workspaceId, ...rest] as const,
};

/** What the user owns and can still restore. */
export const deletedKey = (userId: string) => ['deleted-workspaces', userId] as const;

/** The invitations that the user has received. */
export const receivedKey = (userId: string) => ['received-invitations', userId] as const;

/**
 * Without a connection, requests fail at once and say so, instead of waiting without a word.
 * They are repeated when the connection returns.
 */
export const ONLINE = { networkMode: 'always', refetchOnReconnect: true } as const;
/** Everything loaded inside the workspaces of a user. Most of it names people. */
export const peopleOf = (userId: string) => ({
  queryKey: ['workspace', userId],
  predicate: ({ queryKey }: Query) => queryKey.length > 3,
});

/** Long enough for components that appear together, and short enough to notice a new role. */
export const FRESH_MS = 5_000;

export function useUserId(): string {
  const auth = useAuth();
  return auth.status === 'authenticated' ? auth.userId : '';
}

export const isWorkspaceMissing = (error: unknown): boolean =>
  error instanceof ApiError && error.code === 'WORKSPACE_NOT_FOUND';

/** The only failure of a change with a password that says nothing about the workspace. */
export const isWrongPassword = (error: unknown): boolean =>
  error instanceof ApiError && error.code === 'INVALID_CURRENT_PASSWORD';

const byName = (a: WorkspaceResponse, b: WorkspaceResponse) =>
  a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id);

export function updateList(
  queryClient: QueryClient,
  userId: string,
  change: (list: WorkspaceResponse[]) => WorkspaceResponse[],
): void {
  const key = workspaceKeys.list(userId);
  queryClient.setQueryData<WorkspaceResponse[]>(
    key,
    // Without a list there is nothing to correct.
    (list) => list && change(list),
    // The other entries are as old as before.
    { updatedAt: queryClient.getQueryState(key)?.dataUpdatedAt ?? 0 },
  );
}

/** Adds a workspace that the user has just created or joined to everything that is loaded. */
export function addWorkspace(
  queryClient: QueryClient,
  userId: string,
  workspace: WorkspaceResponse,
): void {
  // First, because the start page leads on as soon as there is a workspace.
  saveLastWorkspace(userId, workspace.id);
  queryClient.setQueryData(workspaceKeys.one(userId, workspace.id), workspace);
  updateList(queryClient, userId, (list) =>
    [...list.filter(({ id }) => id !== workspace.id), workspace].sort(byName),
  );
}

/**
 * Shows a workspace as the API has just confirmed it. Requests that began before the change are
 * cancelled, because they could bring the old name or role back.
 */
export async function replaceWorkspace(
  queryClient: QueryClient,
  userId: string,
  workspace: WorkspaceResponse,
): Promise<void> {
  const listKey = workspaceKeys.list(userId);
  const key = workspaceKeys.one(userId, workspace.id);
  await Promise.all([
    queryClient.cancelQueries({ queryKey: listKey }),
    queryClient.cancelQueries({ queryKey: key, exact: true }),
  ]);
  queryClient.setQueryData(key, workspace);
  updateList(queryClient, userId, (list) =>
    list.map((entry) => (entry.id === workspace.id ? workspace : entry)).sort(byName),
  );
  void queryClient.invalidateQueries({ queryKey: listKey });
}

/** Removes everything about a workspace, except the workspace itself, which pages still show. */
export function dropWorkspaceData(
  queryClient: QueryClient,
  userId: string,
  workspaceId: string,
): void {
  queryClient.removeQueries({
    queryKey: workspaceKeys.one(userId, workspaceId),
    predicate: ({ queryKey }) => queryKey.length > 3,
  });
}

/** For a workspace that the user cannot open any more. */
export function loseWorkspace(queryClient: QueryClient, userId: string, workspaceId: string): void {
  dropWorkspaceData(queryClient, userId, workspaceId);
  updateList(queryClient, userId, (list) => list.filter(({ id }) => id !== workspaceId));
  forgetLastWorkspace(userId, workspaceId);
}

const LOST_ACCESS = ['WORKSPACE_NOT_FOUND', 'PERMISSION_DENIED'];

/**
 * After an answer that contradicts what is known about the access of the user, loads the
 * workspace again. That updates all controls, or closes the workspace.
 */
export function checkAccess(
  queryClient: QueryClient,
  userId: string,
  workspaceId: string,
  error: unknown,
): void {
  if (!(error instanceof ApiError) || !LOST_ACCESS.includes(error.code ?? '')) return;
  void queryClient.invalidateQueries({
    queryKey: workspaceKeys.one(userId, workspaceId),
    exact: true,
  });
}
