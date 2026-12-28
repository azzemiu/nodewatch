import type { WorkspaceResponse } from '@nodewatch/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import type { AuthSession } from '@/lib/auth/auth-session';
import { authKeys, useAuth, useAuthSession } from '@/lib/auth/use-auth';
import { forgetLastWorkspace, saveLastWorkspace } from './last-workspace';
import { workspaceApi } from './workspace-api';

/**
 * Data of a workspace never shares a key with another person or workspace, so an answer that
 * arrives late can only end up where it belongs. Build every key of a workspace with `one`.
 */
export const workspaceKeys = {
  list: (userId: string) => ['workspaces', userId] as const,
  one: (userId: string, workspaceId: string, ...rest: string[]) =>
    ['workspace', userId, workspaceId, ...rest] as const,
};

/**
 * Without a connection, requests fail at once and say so, instead of waiting without a word.
 * They are repeated when the connection returns.
 */
const ONLINE = { networkMode: 'always', refetchOnReconnect: true } as const;
/** Long enough for components that appear together, and short enough to notice a new role. */
const FRESH_MS = 5_000;

function useUserId(): string {
  const auth = useAuth();
  return auth.status === 'authenticated' ? auth.userId : '';
}

/** Fits the address and the API, which accepts both cases. */
export function parseWorkspaceId(value: string | undefined): string | undefined {
  return z.uuid().safeParse(value).success ? value?.toLowerCase() : undefined;
}

export const isWorkspaceMissing = (error: unknown): boolean =>
  error instanceof ApiError && error.code === 'WORKSPACE_NOT_FOUND';

const byName = (a: WorkspaceResponse, b: WorkspaceResponse) =>
  a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id);

function updateList(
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

/** The workspaces of the signed-in user, sorted by name. */
export function useWorkspaces() {
  const session = useAuthSession();
  const userId = useUserId();
  return useQuery({
    queryKey: workspaceKeys.list(userId),
    queryFn: ({ signal }) => workspaceApi.list(session.api, { signal }),
    enabled: userId !== '',
    ...ONLINE,
  });
}

/** Loads a workspace, and corrects what else is known about it. */
async function loadWorkspace(
  session: AuthSession,
  queryClient: QueryClient,
  userId: string,
  workspaceId: string,
  signal: AbortSignal,
): Promise<WorkspaceResponse> {
  try {
    const workspace = await workspaceApi.get(session.api, workspaceId, { signal });
    updateList(queryClient, userId, (list) =>
      list.map((entry) => (entry.id === workspaceId ? workspace : entry)),
    );
    return workspace;
  } catch (error) {
    if (isWorkspaceMissing(error)) {
      // Nothing of it may stay, except this answer.
      const isOther = (key: readonly unknown[]) => key.length > 3;
      queryClient.removeQueries({
        queryKey: workspaceKeys.one(userId, workspaceId),
        predicate: ({ queryKey }) => isOther(queryKey),
      });
      updateList(queryClient, userId, (list) => list.filter(({ id }) => id !== workspaceId));
      forgetLastWorkspace(userId, workspaceId);
    }
    throw error;
  }
}

export type WorkspaceState =
  | { status: 'loading' }
  /** Unknown, deleted, or somebody else's. The API does not say which. */
  | { status: 'missing' }
  | { status: 'failed'; error: unknown; retry: () => void; isRetrying: boolean }
  /** `error` is set when the latest check failed, and the data is from before. */
  | {
      status: 'ready';
      workspace: WorkspaceResponse;
      error: unknown;
      retry: () => void;
      isRetrying: boolean;
    };

/** One workspace with the current role of the user. Without an ID, there is none. */
export function useWorkspace(workspaceId: string | undefined): WorkspaceState {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const listKey = workspaceKeys.list(userId);
  const query = useQuery({
    queryKey: workspaceKeys.one(userId, workspaceId ?? ''),
    queryFn: ({ signal }) => loadWorkspace(session, queryClient, userId, workspaceId ?? '', signal),
    enabled: userId !== '' && workspaceId !== undefined,
    // Switching shows the name and the role at once, and the request checks them.
    initialData: () =>
      queryClient
        .getQueryData<WorkspaceResponse[]>(listKey)
        ?.find((entry) => entry.id === workspaceId),
    initialDataUpdatedAt: () => queryClient.getQueryState(listKey)?.dataUpdatedAt,
    staleTime: FRESH_MS,
    // Somebody can change the role or remove the user while the page is open.
    refetchOnWindowFocus: ({ state }) => (isWorkspaceMissing(state.error) ? false : 'always'),
    ...ONLINE,
  });

  if (workspaceId === undefined || isWorkspaceMissing(query.error)) return { status: 'missing' };
  const retry = () => void query.refetch();
  const again = { error: query.error, retry, isRetrying: query.isFetching };
  if (query.data) return { status: 'ready', workspace: query.data, ...again };
  return query.error ? { status: 'failed', ...again } : { status: 'loading' };
}

/** A rejection by the API is certain. After anything else, the workspace may exist. */
const isCertain = (error: unknown): boolean =>
  !(error instanceof ApiError) ||
  (error.kind === 'http' && error.status !== undefined && error.status < 500);

/** Nobody knows whether the workspace was created. */
export class UnknownOutcomeError extends Error {
  override readonly name = 'UnknownOutcomeError';
  constructor(
    /** Whether the list was loaded afterwards, without the workspace. */
    readonly wasChecked: boolean,
    cause: unknown,
  ) {
    super('The result of the request is unknown', { cause });
  }
}

/**
 * Creates a workspace and adds it to everything that is loaded. The request is never repeated.
 * When its answer is lost, the list shows whether it worked.
 */
export function useCreateWorkspace() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    // Never sent later by itself, when the connection returns.
    networkMode: 'always',
    mutationFn: async (name: string): Promise<WorkspaceResponse> => {
      const known = queryClient.getQueryData<WorkspaceResponse[]>(workspaceKeys.list(userId));
      try {
        return await workspaceApi.create(session.api, { name });
      } catch (error) {
        if (isCertain(error)) throw error;
        // Without an earlier list, an older workspace with the same name could be meant.
        if (!known) throw new UnknownOutcomeError(false, error);
        let list: WorkspaceResponse[];
        try {
          list = await workspaceApi.list(session.api);
        } catch (failure) {
          if (!(failure instanceof ApiError)) throw failure;
          throw new UnknownOutcomeError(false, error);
        }
        const knownIds = new Set(known.map(({ id }) => id));
        const created = list.find(
          (entry) => entry.role === 'OWNER' && entry.name === name && !knownIds.has(entry.id),
        );
        if (!created) throw new UnknownOutcomeError(true, error);
        return created;
      }
    },
    onError: (error) => {
      // The profile on the page is older than this answer.
      if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
        void queryClient.invalidateQueries({ queryKey: authKeys.user(userId) });
      }
    },
    onSuccess: (workspace) => {
      // First, because the start page leads on as soon as there is a workspace.
      saveLastWorkspace(userId, workspace.id);
      queryClient.setQueryData(workspaceKeys.one(userId, workspace.id), workspace);
      updateList(queryClient, userId, (list) =>
        [...list.filter(({ id }) => id !== workspace.id), workspace].sort(byName),
      );
    },
    // The order of the API counts, and other tabs may have changed something.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: workspaceKeys.list(userId) }),
  });
}
