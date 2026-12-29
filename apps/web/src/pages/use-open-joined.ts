import type { WorkspaceResponse } from '@nodewatch/shared';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { ROLE_NAMES, workspacePath } from '@/lib/workspaces/describe-workspace';

/** Opens a workspace that the user has just joined, and says so there. */
export function useOpenJoined({ replaces = false } = {}) {
  const navigate = useNavigate();
  return useCallback(
    async ({ id, name, role }: WorkspaceResponse) => {
      await navigate(workspacePath(id), { replace: replaces });
      toast.success(`You joined ${name}`, { description: `Your role is ${ROLE_NAMES[role]}.` });
    },
    [navigate, replaces],
  );
}
