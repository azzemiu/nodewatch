import { type ReactNode, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { MessageScreen } from '@/components/shared/message-screen';
import { Button } from '@/components/ui/button';
import { describeError } from '@/lib/describe-error';
import { useAuth, useAuthSession, useCurrentUser } from '@/lib/auth/use-auth';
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
  const { revalidate } = useAuthSession();
  const location = useLocation();

  // The browser can bring back a page as it was, after the session has ended elsewhere.
  useEffect(() => {
    const onShow = ({ persisted }: PageTransitionEvent) => {
      if (persisted) void revalidate();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [revalidate]);

  switch (auth.status) {
    case 'initializing':
      return pending;
    case 'unavailable':
      return <Unavailable error={auth.problem} onRetry={auth.retry} />;
    case 'unauthenticated': {
      // The next user may be someone else, who should not start on the page of the last one.
      const isIntended = auth.reason === 'signed-out' || auth.reason === 'password-changed';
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
  const [wasGuest, setWasGuest] = useState(false);
  if (auth.status === 'initializing') return pending;
  if (auth.status === 'authenticated') {
    return (
      <>
        <Navigate to={readReturnTo(location.search, homePath)} replace />
        {/* The form stays while the next page loads. Who was signed in before never sees it. */}
        {wasGuest ? <Outlet /> : pending}
      </>
    );
  }
  if (!wasGuest) setWasGuest(true);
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
          <Button className="pointer-coarse:h-11" onClick={() => void onRetry()}>
            Try again
          </Button>
        }
      >
        <p>{describeError(error)}</p>
      </MessageScreen>
    </div>
  );
}
