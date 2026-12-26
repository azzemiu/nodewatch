import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import type { AuthSession } from '@/lib/auth/auth-session';
import { AuthContext } from '@/lib/auth/use-auth';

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
        queryClient.removeQueries({ predicate: ({ meta }) => meta?.['isPublic'] !== true });
        queryClient.getMutationCache().clear();
      }),
    [session, queryClient],
  );

  return <AuthContext value={session}>{children}</AuthContext>;
}
