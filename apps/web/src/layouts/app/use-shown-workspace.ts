import type { WorkspaceResponse } from '@nodewatch/shared';
import { useState } from 'react';
import { useMatch } from 'react-router';
import { readLastWorkspace } from '@/lib/workspaces/last-workspace';
import { parseWorkspaceId, useWorkspace, useWorkspaces } from '@/lib/workspaces/use-workspaces';

export type ShownWorkspace =
  | { status: 'loading' }
  | { status: 'none'; hasOthers: boolean }
  | { status: 'ready'; workspace: WorkspaceResponse };

/**
 * The workspace that the navigation belongs to. That is the one in the address. Pages about the
 * person have none, so the navigation keeps the one that this tab showed last, as long as the
 * API still lists it.
 */
export function useShownWorkspace(userId: string): ShownWorkspace {
  const address = useMatch('/w/:workspaceId/*')?.params.workspaceId;
  const openId = parseWorkspaceId(address);
  const [lastId, setLastId] = useState(() => readLastWorkspace(userId));
  if (openId !== undefined && openId !== lastId) setLastId(openId);

  const open = useWorkspace(openId);
  const list = useWorkspaces();
  const none = { status: 'none', hasOthers: (list.data?.length ?? 0) > 0 } as const;
  if (address !== undefined) {
    if (open.status === 'ready') return { status: 'ready', workspace: open.workspace };
    return open.status === 'loading' ? { status: 'loading' } : none;
  }
  if (list.isPending) return { status: 'loading' };
  // With a single workspace there is nothing to choose.
  const last =
    list.data?.find(({ id }) => id === lastId) ??
    (list.data?.length === 1 ? list.data[0] : undefined);
  return last ? { status: 'ready', workspace: last } : none;
}
