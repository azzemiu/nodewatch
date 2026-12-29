import type { QueryClient } from '@tanstack/react-query';
import { authKeys } from './auth/use-auth';
import { peopleOf } from './workspaces/workspace-cache';

/** Loads everything again that shows the own name or the own sessions. */
export function refreshAccount(queryClient: QueryClient, userId: string): void {
  void queryClient.invalidateQueries({ queryKey: authKeys.all(userId) });
  void queryClient.invalidateQueries(peopleOf(userId));
}
