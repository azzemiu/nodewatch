import { useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '@/lib/auth/use-auth';
import { withKnownOutcome } from '@/lib/outcome';
import { useSingleMutation } from '@/lib/use-single-mutation';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { workspaceApi } from '@/lib/workspaces/workspace-api';
import { checkAccess, replaceWorkspace, useUserId } from '@/lib/workspaces/workspace-cache';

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
