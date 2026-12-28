import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { AuthHeading } from './auth-heading';
import { AuthLink } from './auth-link';
import { AuthResult } from './auth-result';
import { MailSymbol } from './auth-symbol';
import { FormMessage } from '@/components/form/form-message';
import { EmailRequestForm } from './email-request-form';
import { NoLinkHeading } from './no-link-heading';
import { SubmitButton } from '@/components/form/submit-button';
import type { LinkStatus } from './use-email-link';
import type { EmailRequestState } from './use-email-request';
import { useFailure } from '@/lib/use-failure';

export interface VerifyEmailProps {
  status: LinkStatus;
  onVerify: () => void;
  /** Why an attempt failed, while the link may still work. */
  error?: unknown;
  resend: EmailRequestState;
  isSignedIn: boolean;
  /** Of the signed-in user, who may be somebody else than the owner of the link. */
  account?: { email: string; isVerified: boolean } | undefined;
  signInPath: string;
  appPath: string;
}

/** Everything that can happen after somebody opens the link from the email. */
export function VerifyEmail({ status, ...props }: VerifyEmailProps) {
  if (status === 'done') return <Verified {...props} />;
  if (status === 'invalid' || status === 'missing') return <NoLink status={status} {...props} />;
  return <Confirmation isPending={status === 'pending'} {...props} />;
}

type StateProps = Omit<VerifyEmailProps, 'status'>;

/** Nothing happens without the button, because programs that check emails open links too. */
function Confirmation({ isPending, onVerify, error }: StateProps & { isPending: boolean }) {
  const { text, seconds } = useFailure(error);
  const isBlocked = seconds > 0;
  return (
    <>
      <AuthHeading
        title="Verify your email address"
        description="Confirm that this address belongs to you."
      />
      <MailSymbol />
      <form
        noValidate
        aria-label="Verify your email address"
        className="auth-enter mt-8"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isPending && !isBlocked) onVerify();
        }}
      >
        <SubmitButton
          state={isPending ? 'pending' : isBlocked ? 'blocked' : 'ready'}
          labels={['Verify email address', 'Verifying…', 'Verified']}
          wait={{ label: 'Try again', seconds }}
        />
        <div className="grid min-h-14">
          <FormMessage role="alert" isError text={isPending ? undefined : text} />
        </div>
        <p role="status" className="sr-only">
          {isPending ? 'Verifying your email address.' : ''}
        </p>
      </form>
      <p className="auth-enter type-small text-center text-balance text-muted-foreground">
        You didn’t create an account? Close this page, and the address stays unverified.
      </p>
    </>
  );
}

function Verified({ isSignedIn, account, signInPath, appPath }: StateProps) {
  return (
    <>
      <AuthResult title="Email verified" description="Your email address has been verified." />
      <MailSymbol mark="done" />
      <div className="auth-enter mt-8">
        <Button asChild size="lg" className="h-11 w-full text-base">
          {/* Replaced, because this page has nothing more to do. */}
          <Link to={isSignedIn ? appPath : signInPath} replace>
            {isSignedIn ? 'Continue to Nodewatch' : 'Continue to sign in'}
          </Link>
        </Button>
      </div>
      <Account account={account} />
    </>
  );
}

/** Somebody can open a link for one account while signed in with another. */
function Account({ account }: Pick<VerifyEmailProps, 'account'>) {
  // As high as what was here before, so that the title stays in place.
  return (
    <p className="type-small mt-4 min-h-20 text-center text-balance wrap-anywhere text-muted-foreground">
      {account && `You are signed in as ${account.email}.`}
      {account && !account.isVerified && ' This address is not verified yet.'}
    </p>
  );
}

function NoLink({
  status,
  resend,
  isSignedIn,
  signInPath,
  appPath,
}: StateProps & { status: 'invalid' | 'missing' }) {
  return (
    <>
      <NoLinkHeading status={status} />
      <EmailRequestForm
        {...resend}
        label="Request a new link"
        waitLabel="New link"
        isPrimary
        className="auth-enter mt-6"
      />
      <AuthLink
        question={
          status === 'invalid' ? 'Used it before? Then you’re verified.' : 'Already verified?'
        }
        to={isSignedIn ? appPath : signInPath}
      >
        {isSignedIn ? 'Open Nodewatch' : 'Sign in'}
      </AuthLink>
    </>
  );
}
