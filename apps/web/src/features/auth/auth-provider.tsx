import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import type { AuthSession } from '@/lib/auth/auth-session';
import { AuthContext } from '@/lib/auth/use-auth';
import { forgetLinkToken } from '@/lib/link-token';
import { refreshAccount } from '@/lib/refresh-account';
import { forgetLastWorkspace } from '@/lib/workspaces/last-workspace';

interface AuthProviderProps {
  session: AuthSession;
  children: ReactNode;
}

export function AuthProvider({ session, children }: AuthProviderProps) {
  const queryClient = useQueryClient();

  useEffect(() => session.stop, [session]);

  // Everything is private unless a query says otherwise, so nothing is left by accident.
  useEffect(
    () =>
      session.onEnd(() => {
        // Still the state from before.
        const state = session.getState();
        if (state.status === 'authenticated') forgetLastWorkspace(state.userId);
        queryClient.removeQueries({ predicate: ({ meta }) => meta?.['isPublic'] !== true });
        queryClient.getMutationCache().clear();
        // An invitation that this person has opened is not for the next one.
        forgetLinkToken('/invite');
      }),
    [session, queryClient],
  );

  useEffect(
    () =>
      session.onAccountChange(() => {
        const state = session.getState();
        if (state.status === 'authenticated') refreshAccount(queryClient, state.userId);
      }),
    [session, queryClient],
  );

  return <AuthContext value={session}>{children}</AuthContext>;
}
