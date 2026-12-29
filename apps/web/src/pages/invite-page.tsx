import type { InvitationPreviewResponse } from '@nodewatch/shared';
import { type ReactNode, useCallback, useLayoutEffect } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AuthHeading } from '@/features/auth/auth-heading';
import { AuthLink } from '@/features/auth/auth-link';
import { AuthResult } from '@/features/auth/auth-result';
import { MailSymbol } from '@/features/auth/auth-symbol';
import { withReturnTo } from '@/features/auth/return-to';
import { UnverifiedEmail } from '@/features/auth/unverified-email';
import { useSignOut } from '@/features/auth/use-account-actions';
import { AnswerButtons } from '@/features/invitations/answer-buttons';
import {
  INVITE_PATH,
  readClosing,
  useInvitationLink,
} from '@/features/invitations/use-invitation-link';
import { useAnswerInvitation } from '@/features/invitations/use-received-invitations';
import { useAuth, useCurrentUser } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { formatDay } from '@/lib/format-day';
import { usePageTitle } from '@/lib/use-page-title';
import { fullName, ROLE_NAMES, WORKSPACES_PATH } from '@/lib/workspaces/describe-workspace';
import { ReceivedInvitations } from './received-invitations';
import { useOpenJoined } from './use-open-joined';

// The address of this page without the link, which never becomes part of another address.
const HERE = { pathname: INVITE_PATH, search: '', hash: '' };
const SIGN_IN = withReturnTo('/login', HERE);
const REGISTER = withReturnTo('/register', HERE);
const WIDE = 'h-11 w-full text-base';

/** What a closed invitation means for the person who opened its link. */
const CLOSED: Record<string, { title: string; text: string }> = {
  INVITATION_ACCEPTED: {
    title: 'Already accepted',
    text: 'This invitation was used before. If that was you, the workspace is in your list.',
  },
  INVITATION_DECLINED: {
    title: 'Invitation declined',
    text: 'To join after all, ask the person who invited you for a new invitation.',
  },
  INVITATION_REVOKED: {
    title: 'Invitation revoked',
    text: 'Somebody in the workspace took it back. Ask the person who invited you.',
  },
  INVITATION_EXPIRED: {
    title: 'Invitation expired',
    text: 'Ask the person who invited you to send it again.',
  },
};
const UNKNOWN_LINK = {
  title: 'This link doesn’t work',
  text: 'It is incomplete, or a newer email has replaced it. Open the link in the latest email, or look in your account, which shows all open invitations.',
};

/**
 * The link of an invitation. Works for everybody, signed in or not. Opening it shows what it is
 * about and changes nothing.
 */
export function InvitePage() {
  usePageTitle('Invitation');
  const { link, readToken, forget } = useInvitationLink();
  const openJoined = useOpenJoined({ replaces: true });
  const answer = useAnswerInvitation({
    readToken,
    onAnswered: (result) => {
      forget();
      if (result.kind === 'accepted') void openJoined(result.workspace);
    },
  });
  // Somebody else was faster, for example another tab or the person who sent it.
  const closing = readClosing(answer.error);
  useLayoutEffect(() => {
    if (closing) forget();
  }, [closing, forget]);

  if (closing) return <Closed reason={closing} />;
  if (answer.data?.kind === 'declined') return <Closed reason="INVITATION_DECLINED" />;
  if (answer.data) {
    return <LoadingState className="min-h-64">Opening {answer.data.workspace.name}…</LoadingState>;
  }
  switch (link.status) {
    case 'loading':
      return (
        <div role="status" className="flex flex-col items-center gap-4">
          <span className="sr-only">Loading the invitation…</span>
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="mt-8 h-24 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      );
    case 'failed':
      return (
        <ErrorState title="The invitation could not be loaded" onRetry={link.retry}>
          {describeError(link.error)}
        </ErrorState>
      );
    case 'closed':
      return <Closed reason={link.reason} />;
    case 'missing':
      return <WithoutLink />;
    case 'ready':
      return <Invitation invitation={link.invitation} answer={answer} />;
  }
}

interface InvitationProps {
  invitation: InvitationPreviewResponse;
  answer: ReturnType<typeof useAnswerInvitation>;
}

function Invitation({ invitation, answer }: InvitationProps) {
  const { workspaceName, role, invitedBy, email, expiresAt } = invitation;
  return (
    <>
      <AuthHeading
        title={`Join ${workspaceName}`}
        description={`${fullName(invitedBy)} invited you to this workspace.`}
      />
      <dl className="auth-enter mt-8 divide-y border-y">
        <Fact label="Your role">{ROLE_NAMES[role]}</Fact>
        <Fact label="For">{email}</Fact>
        <Fact label="Ends on">{formatDay(expiresAt)}</Fact>
      </dl>
      <div className="auth-enter mt-6">
        <NextStep invitation={invitation} answer={answer} />
      </div>
    </>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex gap-4 py-3">
    <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
    <dd className="min-w-0 wrap-anywhere">{children}</dd>
  </div>
);

/** What this person has to do before the invitation can be answered, if anything. */
function NextStep({ invitation, answer }: InvitationProps) {
  const auth = useAuth();
  const { data: user, error, isFetching, refetch } = useCurrentUser({ sharesRecent: true });
  const refresh = useCallback(() => void refetch({ cancelRefetch: false }), [refetch]);

  if (auth.status === 'unauthenticated') {
    return (
      <>
        <div className="flex flex-col gap-2">
          <Button asChild size="lg" className={WIDE}>
            <Link to={SIGN_IN}>Sign in to accept</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className={WIDE}>
            <Link to={REGISTER}>Create an account</Link>
          </Button>
        </div>
        <p className="type-small mt-4 text-center text-balance wrap-anywhere text-muted-foreground">
          Use {invitation.email}. Other accounts cannot accept this invitation.
        </p>
      </>
    );
  }
  if (auth.status === 'unavailable' || (!user && error)) {
    return (
      <ErrorState
        title="Your account could not be loaded"
        className="px-0 py-4"
        isRetrying={isFetching}
        onRetry={() => void (auth.status === 'unavailable' ? auth.retry() : refetch())}
      >
        {describeError(auth.status === 'unavailable' ? auth.problem : error)}
      </ErrorState>
    );
  }
  if (!user) {
    return (
      <div role="status">
        <span className="sr-only">Checking your account…</span>
        <Skeleton className="h-11" />
      </div>
    );
  }
  // The API compares them, too. Capital letters make no difference there.
  if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
    return <OtherAccount email={user.email} invited={invitation.email} />;
  }
  if (!user.emailVerifiedAt) {
    return (
      <section aria-labelledby="verify-first">
        <h2 id="verify-first" className="type-h3 mb-1.5">
          Verify your email address first
        </h2>
        <UnverifiedEmail email={user.email} onRefresh={refresh}>
          Open the link in the email from us to {user.email}, and leave this page open. It then
          continues by itself.
        </UnverifiedEmail>
      </section>
    );
  }
  return (
    <AnswerButtons
      isLarge
      workspaceName={invitation.workspaceName}
      isPending={answer.isPending}
      error={answer.error}
      onAccept={() => void answer.run('accept', invitation.id)}
      onDecline={() => void answer.run('decline', invitation.id)}
    />
  );
}

/** Signing out forgets the link. The next account finds the invitation in its own list. */
function OtherAccount({ email, invited }: { email: string; invited: string }) {
  const navigate = useNavigate();
  const signOut = useSignOut();
  const change = async () => {
    if (await signOut.run()) await navigate(SIGN_IN, { replace: true });
  };
  return (
    <section aria-labelledby="other-account">
      <h2 id="other-account" className="type-h3 mb-1.5">
        This is for another account
      </h2>
      <p className="type-small wrap-anywhere text-muted-foreground">
        You are signed in as <span className="font-medium text-foreground">{email}</span>. Sign in
        as <span className="font-medium text-foreground">{invited}</span> to accept. You find the
        invitation there, without the link.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <Button
          size="lg"
          className={WIDE}
          isLoading={signOut.isPending}
          onClick={() => void change()}
        >
          {signOut.isPending ? 'Signing out…' : 'Sign out and switch'}
        </Button>
        <Button asChild size="lg" variant="outline" className={WIDE}>
          <Link to="/app">Stay signed in</Link>
        </Button>
      </div>
      <p role="alert" className="type-small mt-2 text-destructive empty:hidden">
        {signOut.error === undefined
          ? undefined
          : `Signing out was not confirmed. ${describeError(signOut.error) ?? ''}`}
      </p>
    </section>
  );
}

/** Neither an error nor a dead end: the invitation is also in the account. */
function WithoutLink() {
  const auth = useAuth();
  const { data: user, refetch } = useCurrentUser({ sharesRecent: true });
  const refresh = useCallback(() => void refetch({ cancelRefetch: false }), [refetch]);
  if (auth.status !== 'authenticated') {
    return (
      <>
        <AuthHeading
          title="Open the link in your email"
          description="Reloading this page removes the link. Open it again, or sign in, because your account shows the invitation, too."
        />
        <MailSymbol />
        <div className="auth-enter mt-8">
          <Button asChild size="lg" className={WIDE}>
            <Link to={SIGN_IN}>Sign in</Link>
          </Button>
        </div>
        <AuthLink question="New to Nodewatch?" to={REGISTER}>
          Create an account
        </AuthLink>
      </>
    );
  }
  return (
    <>
      <AuthHeading
        title="Your invitations"
        description={user ? `For ${user.email}` : 'For your account'}
      />
      <div className="auth-enter mt-8">
        {user && !user.emailVerifiedAt ? (
          <UnverifiedEmail email={user.email} onRefresh={refresh}>
            Verify your email address first. Your invitations then appear here.
          </UnverifiedEmail>
        ) : (
          <ReceivedInvitations
            isMain
            empty={
              <p className="text-center text-balance text-muted-foreground">
                There is no open invitation for this address. If you expected one, check that it was
                sent to this address, or ask the person who invited you.
              </p>
            }
          />
        )}
      </div>
      <AuthLink to="/app">Open Nodewatch</AuthLink>
    </>
  );
}

function Closed({ reason }: { reason: string }) {
  const auth = useAuth();
  const { title, text } = CLOSED[reason] ?? UNKNOWN_LINK;
  const isSignedIn = auth.status === 'authenticated';
  return (
    <>
      <AuthResult title={title} description={text} />
      <MailSymbol mark="problem" />
      <div className="auth-enter mt-8">
        <Button asChild size="lg" className={WIDE}>
          {/* Both lead to a list of the invitations that are open. */}
          <Link to={isSignedIn ? WORKSPACES_PATH : SIGN_IN} replace>
            {isSignedIn ? 'Workspaces and invitations' : 'Sign in'}
          </Link>
        </Button>
      </div>
    </>
  );
}
