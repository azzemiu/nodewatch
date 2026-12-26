import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { MessageScreen } from '@/components/shared/message-screen';
import { buttonStyles } from '@/components/ui/button-styles';
import { describeError } from '@/lib/describe-error';
import { useAuth, useCurrentUser } from '@/lib/auth/use-auth';
import { readReturnTo, withReturnTo } from './return-to';

/*
 * Layout routes that decide whether their children can be shown. They only guide the user:
 * the API checks every request. Public pages need no guard.
 */

interface GuardProps {
  /** Shown while the session is being restored. Empty by default, so nothing flashes. */
  pending?: ReactNode;
}

/** The path must exist and must be public or in `GuestOnly`. */
export function RequireSession({ signInPath, pending }: GuardProps & { signInPath: string }) {
  const auth = useAuth();
  const location = useLocation();
  switch (auth.status) {
    case 'initializing':
      return pending;
    case 'unavailable':
      return <Unavailable error={auth.problem} onRetry={auth.retry} />;
    case 'unauthenticated': {
      // The next user may be someone else, who should not start on the page of the last one.
      const isIntended = auth.reason === 'signed-out';
      const target = isIntended ? signInPath : withReturnTo(signInPath, location);
      return <Navigate to={target} replace />;
    }
    case 'authenticated':
      // Another user can sign in in another tab. Nothing of the previous one may stay visible.
      return <Outlet key={auth.userId} />;
  }
}

/** For pages such as sign-in. Leads signed-in users to the page they wanted, or to `homePath`. */
export function GuestOnly({ homePath, pending }: GuardProps & { homePath: string }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.status === 'initializing') return pending;
  if (auth.status === 'authenticated') {
    return <Navigate to={readReturnTo(location.search, homePath)} replace />;
  }
  // Also when the API is unavailable. The form then reports the problem.
  return <Outlet />;
}

/**
 * Use this within `RequireSession`, and only where the API needs a verified address. The page
 * at `verifyPath` must not have this guard.
 */
export function RequireVerifiedEmail({ verifyPath, pending }: GuardProps & { verifyPath: string }) {
  const { data: user, error, isFetching, refetch } = useCurrentUser();
  const location = useLocation();
  if (user?.emailVerifiedAt) return <Outlet />;
  // The profile may be older than the verification.
  if (isFetching) return pending;
  if (user && !error) {
    return <Navigate to={withReturnTo(verifyPath, location)} replace />;
  }
  return error ? <Unavailable error={error} onRetry={refetch} /> : pending;
}

function Unavailable({ error, onRetry }: { error: unknown; onRetry: () => Promise<unknown> }) {
  return (
    <div role="alert">
      <MessageScreen
        title="Your account is temporarily unavailable"
        actions={
          <button type="button" className={buttonStyles()} onClick={() => void onRetry()}>
            Try again
          </button>
        }
      >
        <p>{describeError(error)}</p>
      </MessageScreen>
    </div>
  );
}
