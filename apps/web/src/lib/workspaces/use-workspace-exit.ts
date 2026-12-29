import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { forgetLastWorkspace } from './last-workspace';
import { updateList, useUserId, workspaceKeys } from './workspace-cache';

/**
 * For a workspace that the user has just left or deleted. The returned function removes it from
 * the list and from the storage, and then calls `onLeft` to open another page.
 *
 * The page stays until the next one is ready, even after the address has changed. Without its
 * data, it would ask for it again, and again after each rejection. So the data goes together with
 * the page, or at once if the user is already elsewhere, who then also stays there.
 */
export function useWorkspaceExit(workspaceId: string) {
  const queryClient = useQueryClient();
  const userId = useUserId();
  const hasLeft = useRef(false);
  const isShown = useRef(false);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
      if (hasLeft.current) {
        queryClient.removeQueries({ queryKey: workspaceKeys.one(userId, workspaceId) });
      }
    };
  }, [queryClient, userId, workspaceId]);

  return async (onLeft: () => Promise<void> | void): Promise<void> => {
    // First, because the next page chooses among the workspaces that are left.
    await queryClient.cancelQueries({ queryKey: workspaceKeys.list(userId) });
    updateList(queryClient, userId, (list) => list.filter(({ id }) => id !== workspaceId));
    forgetLastWorkspace(userId, workspaceId);
    hasLeft.current = true;
    if (isShown.current) await onLeft();
    else queryClient.removeQueries({ queryKey: workspaceKeys.one(userId, workspaceId) });
    void queryClient.invalidateQueries({ queryKey: workspaceKeys.list(userId) });
  };
}
