import type { DeletedWorkspaceResponse, WorkspaceResponse } from '@nodewatch/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '@/lib/auth/use-auth';
import { useSeriousAction } from '@/lib/use-serious-action';
import { workspaceApi } from '@/lib/workspaces/workspace-api';
import {
  addWorkspace,
  deletedKey,
  FRESH_MS,
  isWorkspaceMissing,
  isWrongPassword,
  ONLINE,
  useUserId,
  workspaceKeys,
} from '@/lib/workspaces/workspace-cache';

/** What the user has owned and can still restore, the latest first. */
export function useDeletedWorkspaces() {
  const session = useAuthSession();
  const userId = useUserId();
  return useQuery({
    queryKey: deletedKey(userId),
    queryFn: ({ signal }) => workspaceApi.listDeleted(session.api, { signal }),
    enabled: userId !== '',
    staleTime: FRESH_MS,
    ...ONLINE,
  });
}

export function useRestoreWorkspace() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  /** Undefined while the workspace is still deleted. */
  const findActive = async (id: string): Promise<WorkspaceResponse | undefined> => {
    try {
      return await workspaceApi.get(session.api, id);
    } catch (error) {
      if (isWorkspaceMissing(error)) return undefined;
      throw error;
    }
  };
  return useSeriousAction({
    change: async ({ id }: DeletedWorkspaceResponse, currentPassword: string) => {
      try {
        return await workspaceApi.restore(session.api, id, { currentPassword });
      } catch (error) {
        // Another tab may have been faster, which is what the user wanted.
        const active = isWorkspaceMissing(error) ? await findActive(id) : undefined;
        if (active) return active;
        throw error;
      }
    },
    check: ({ id }) => findActive(id),
    onDone: async (workspace) => {
      await queryClient.cancelQueries({ queryKey: workspaceKeys.list(userId) });
      addWorkspace(queryClient, userId, workspace);
      queryClient.setQueryData<DeletedWorkspaceResponse[]>(deletedKey(userId), (list) =>
        list?.filter(({ id }) => id !== workspace.id),
      );
      void queryClient.invalidateQueries({ queryKey: workspaceKeys.list(userId) });
      void queryClient.invalidateQueries({ queryKey: deletedKey(userId) });
    },
    onFailed: (error) => {
      if (!isWrongPassword(error)) {
        void queryClient.invalidateQueries({ queryKey: deletedKey(userId) });
      }
    },
  });
}
