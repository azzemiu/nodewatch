import type { DeletedWorkspaceResponse } from '@nodewatch/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '@/lib/auth/use-auth';
import { withKnownOutcome } from '@/lib/outcome';
import { useSeriousAction } from '@/lib/use-serious-action';
import { useSingleMutation } from '@/lib/use-single-mutation';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { useWorkspaceExit } from '@/lib/workspaces/use-workspace-exit';
import { workspaceApi } from '@/lib/workspaces/workspace-api';
import {
  checkAccess,
  deletedKey,
  isWrongPassword,
  replaceWorkspace,
  useUserId,
  workspaceKeys,
} from '@/lib/workspaces/workspace-cache';

/** The new name appears everywhere after the API has confirmed it. */
export function useRenameWorkspace() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  return useSingleMutation({
    networkMode: 'always',
    mutationFn: (name: string) =>
      withKnownOutcome(
        () => workspaceApi.rename(session.api, id, { name }),
        async () => {
          const workspace = await workspaceApi.get(session.api, id);
          return workspace.name === name ? workspace : undefined;
        },
      ),
    onError: (error) => checkAccess(queryClient, userId, id, error),
    onSuccess: (workspace) => replaceWorkspace(queryClient, userId, workspace),
  });
}

/** `onDeleted` opens another page. It does not run when the user is already elsewhere. */
export function useDeleteWorkspace(
  onDeleted: (deleted: DeletedWorkspaceResponse) => Promise<void> | void,
) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  const exit = useWorkspaceExit(id);
  return useSeriousAction({
    change: (
      workspaceId: string,
      confirmation: { workspaceName: string; currentPassword: string },
    ) => workspaceApi.delete(session.api, workspaceId, confirmation),
    check: async (workspaceId) =>
      (await workspaceApi.listDeleted(session.api)).find((entry) => entry.id === workspaceId),
    onDone: async (deleted) => {
      void queryClient.invalidateQueries({ queryKey: deletedKey(userId) });
      await exit(() => onDeleted(deleted));
    },
    onFailed: (error) => {
      // Somebody may have renamed the workspace, or the user may not own it any more.
      if (isWrongPassword(error)) return;
      void queryClient.invalidateQueries({
        queryKey: workspaceKeys.one(userId, id),
        exact: true,
      });
    },
  });
}
