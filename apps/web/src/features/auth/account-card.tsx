import './auth.css';
import type { UserProfile } from '@nodewatch/shared';
import { type ReactNode, useCallback, useEffect } from 'react';
import { StatusBadge } from '@/components/shared/status';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth, useAuthSession, useCurrentUser } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { EmailRequestForm } from './email-request-form';
import { useSignOut } from './use-account-actions';
import { useVerificationRequest } from './use-email-request';

/** As high as most profiles, so that little moves when one arrives. */
const PLACE = 'min-h-55 border-y';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="type-small text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}

interface ProfileProps {
  user: UserProfile;
  /** Asks for the profile again. */
  onRefresh: () => void;
}

function EmailStatus({ user, onRefresh }: ProfileProps) {
  const isVerified = user.emailVerifiedAt !== null;
  return (
    <>
      {/* The address can be verified in another tab, while this one is open. */}
      <div role="status">
        <StatusBadge status={isVerified ? 'operational' : 'warning'}>
          {isVerified ? 'Verified' : 'Not verified'}
        </StatusBadge>
      </div>
      {!isVerified && <Unverified email={user.email} onRefresh={onRefresh} />}
    </>
  );
}

function Unverified({ email, onRefresh }: { email: string; onRefresh: () => void }) {
  const resend = useVerificationRequest();

  // The query notices only when the tab was hidden. With two windows next to each other, the
  // page stays visible while the link is opened.
  useEffect(() => {
    window.addEventListener('focus', onRefresh);
    return () => window.removeEventListener('focus', onRefresh);
  }, [onRefresh]);

  return (
    <>
      <p className="type-small mt-2 text-muted-foreground">
        Open the link in the email from us to show that this address is yours. Creating and joining
        workspaces will need it.
      </p>
      <EmailRequestForm {...resend} email={email} className="mt-4 max-w-80" />
    </>
  );
}

function Profile({ user, onRefresh }: ProfileProps) {
  return (
    <dl className="divide-y border-y">
      <Row label="Name">
        {user.firstName} {user.lastName}
      </Row>
      <Row label="Email address">{user.email}</Row>
      <Row label="Email status">
        <EmailStatus user={user} onRefresh={onRefresh} />
      </Row>
    </dl>
  );
}

/** The profile of the signed-in user, and the way out. Signing out also works without the profile. */
export function AccountCard() {
  const session = useAuthSession();
  const auth = useAuth();
  const { data: user, error, isFetching, refetch } = useCurrentUser();
  const signOut = useSignOut();
  const problem = auth.status === 'authenticated' ? auth.problem : undefined;

  // A request that already runs is enough.
  const refresh = useCallback(() => void refetch({ cancelRefetch: false }), [refetch]);

  const retry = async () => {
    if (problem) await auth.retry();
    // The answer may have been that the session is over.
    if (session.getState().status === 'authenticated') await refetch();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild>
          <h2>Your account</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {user ? (
          <Profile user={user} onRefresh={refresh} />
        ) : error ? (
          <ErrorState
            title="Your profile could not be loaded"
            onRetry={() => void retry()}
            isRetrying={isFetching}
            className={PLACE}
          >
            {describeError(error)}
          </ErrorState>
        ) : (
          <LoadingState className={PLACE}>Loading your profile…</LoadingState>
        )}
        {user && Boolean(problem ?? error) && (
          <Alert variant="warning" role="status" className="mt-5">
            <AlertTitle>The connection was interrupted</AlertTitle>
            <AlertDescription>
              <p>{describeError(problem ?? error)}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 pointer-coarse:h-11"
                isLoading={isFetching}
                onClick={() => void retry()}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
      <CardFooter className="flex-col items-start gap-4">
        <Button
          variant="outline"
          className="pointer-coarse:h-11"
          isLoading={signOut.isPending}
          onClick={() => void signOut.run()}
        >
          {signOut.isPending ? 'Signing out…' : 'Sign out'}
        </Button>
        {/* Below the button, so that the button stays where it was. */}
        {signOut.error !== undefined && (
          <Alert variant="destructive" role="alert">
            <AlertTitle>Signing out was not confirmed</AlertTitle>
            <AlertDescription>
              {describeError(signOut.error)} Until it works, treat this browser as signed in.
            </AlertDescription>
          </Alert>
        )}
      </CardFooter>
    </Card>
  );
}
