import { queryOptions, useQuery } from '@tanstack/react-query';
import { createContext, use, useEffect, useSyncExternalStore } from 'react';
import { authApi } from './auth-api';
import type { AuthSession, AuthState } from './auth-session';

export const AuthContext = createContext<AuthSession | undefined>(undefined);

/** For hooks that carry out an action. Components use the hooks, not the session. */
export function useAuthSession(): AuthSession {
  const session = use(AuthContext);
  if (!session) throw new Error('Authentication hooks need an AuthProvider');
  return session;
}

/**
 * Whether the user is signed in. The first component that uses this restores the session, so
 * pages that work without an account do not depend on it.
 */
export function useAuth(): AuthState & { retry: () => Promise<void> } {
  const session = useAuthSession();
  useEffect(() => session.start(), [session]);
  const state = useSyncExternalStore(session.subscribe, session.getState);
  return { ...state, retry: session.retry };
}

/**
 * Whether it is already known that the user is signed in. Unlike `useAuth`, this never starts
 * the session, so public pages can use it without a request.
 */
export function useIsKnownUser(): boolean {
  const { subscribe, getState } = useAuthSession();
  return useSyncExternalStore(subscribe, () => getState().status === 'authenticated');
}

const AUTH_KEY = 'auth';
export const authKeys = {
  all: (userId: string) => [AUTH_KEY, userId] as const,
  user: (userId: string) => [AUTH_KEY, userId, 'user'] as const,
  sessions: (userId: string) => [AUTH_KEY, userId, 'sessions'] as const,
};

function currentUserOptions(session: AuthSession, userId: string | undefined) {
  return queryOptions({
    queryKey: authKeys.user(userId ?? ''),
    queryFn: ({ signal }) => authApi.getCurrentUser(session.api, { signal }),
    enabled: userId !== undefined,
    // The address may have been verified in another tab, so do not rely on an old answer.
    staleTime: ({ state }) => (state.data?.emailVerifiedAt ? 30_000 : 0),
    refetchOnWindowFocus: 'always',
  });
}

/**
 * The profile of the signed-in user. `refetch` updates it. No data without a user.
 *
 * With `sharesRecent`, a component accepts an answer of the last seconds. This is for pages that
 * open right after another one has asked, where a second request would tell nothing new.
 */
export function useCurrentUser({ sharesRecent = false } = {}) {
  const session = useAuthSession();
  const auth = useAuth();
  return useQuery({
    ...currentUserOptions(session, auth.status === 'authenticated' ? auth.userId : undefined),
    ...(sharesRecent && { staleTime: 5_000 }),
  });
}

/** Undefined until the profile is loaded, and without a user. */
export function useIsEmailVerified(): boolean | undefined {
  const { data } = useCurrentUser({ sharesRecent: true });
  return data && data.emailVerifiedAt !== null;
}
