import type { WorkspaceResponse } from '@nodewatch/shared';
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import type { AuthSession } from '@/lib/auth/auth-session';
import { authKeys, useAuthSession } from '@/lib/auth/use-auth';
import { UnknownOutcomeError, withKnownOutcome } from '@/lib/outcome';
import { useSingleMutation } from '@/lib/use-single-mutation';
import { workspaceApi } from './workspace-api';
import {
  addWorkspace,
  dropWorkspaceData,
  FRESH_MS,
  isWorkspaceMissing,
  loseWorkspace,
  ONLINE,
  updateList,
  useUserId,
  workspaceKeys,
} from './workspace-cache';

/** Fits the address and the API, which accepts both cases. */
export function parseWorkspaceId(value: string | undefined): string | undefined {
  return z.uuid().safeParse(value).success ? value?.toLowerCase() : undefined;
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
    const before = queryClient.getQueryData<WorkspaceResponse>(
      workspaceKeys.one(userId, workspaceId),
    );
    const workspace = await workspaceApi.get(session.api, workspaceId, { signal });
    // With another role, the user may see less than before, for example no addresses.
    if (before && before.role !== workspace.role) {
      dropWorkspaceData(queryClient, userId, workspaceId);
    }
    updateList(queryClient, userId, (list) =>
      list.map((entry) => (entry.id === workspaceId ? workspace : entry)),
    );
    return workspace;
  } catch (error) {
    if (isWorkspaceMissing(error)) {
      // Nothing of it may stay, except this answer.
      loseWorkspace(queryClient, userId, workspaceId);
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

/**
 * Creates a workspace and adds it to everything that is loaded. The request is never repeated.
 * When its answer is lost, the list shows whether it worked.
 */
export function useCreateWorkspace() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useSingleMutation({
    // Never sent later by itself, when the connection returns.
    networkMode: 'always',
    mutationFn: async (name: string): Promise<WorkspaceResponse> => {
      const known = queryClient.getQueryData<WorkspaceResponse[]>(workspaceKeys.list(userId));
      return withKnownOutcome(
        () => workspaceApi.create(session.api, { name }),
        async () => {
          // Without an earlier list, an older workspace with the same name could be meant.
          if (!known) throw new UnknownOutcomeError(false);
          const list = await workspaceApi.list(session.api);
          const knownIds = new Set(known.map(({ id }) => id));
          return list.find(
            (entry) => entry.role === 'OWNER' && entry.name === name && !knownIds.has(entry.id),
          );
        },
      );
    },
    onError: (error) => {
      // The profile on the page is older than this answer.
      if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
        void queryClient.invalidateQueries({ queryKey: authKeys.user(userId) });
      }
    },
    onSuccess: (workspace) => {
      addWorkspace(queryClient, userId, workspace);
    },
    // The order of the API counts, and other tabs may have changed something.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: workspaceKeys.list(userId) }),
  });
}
