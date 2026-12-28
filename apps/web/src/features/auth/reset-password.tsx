import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { getFieldErrors } from '@/lib/describe-error';
import { checkNewPassword, type NewPasswordEntries } from './account-rules';
import { AuthHeading } from './auth-heading';
import { AuthLink } from './auth-link';
import { AuthResult } from './auth-result';
import { LockSymbol } from './auth-symbol';
import { NewPasswordFields } from './new-password-fields';
import { NoLinkHeading } from './no-link-heading';
import { SubmitButton } from '@/components/form/submit-button';
import type { LinkStatus } from './use-email-link';
import { useNewPasswordForm } from './use-new-password-form';

export interface ResetPasswordProps {
  status: LinkStatus;
  onReset: (password: string) => void;
  /** Why an attempt failed, while the link may still work. */
  error?: unknown;
  isSignedIn: boolean;
  /**
   * The address of the user who is still signed in after the change. That is somebody else than
   * the owner of the link, whose sessions have all ended.
   */
  otherAccount?: string | undefined;
  signInPath: string;
  appPath: string;
  /** Where a new link can be requested. */
  forgotPasswordPath: string;
}

/** Everything that can happen after somebody opens the link from the email. */
export function ResetPassword({ status, ...props }: ResetPasswordProps) {
  if (status === 'done') return <Changed {...props} />;
  if (status === 'invalid' || status === 'missing') return <NoLink status={status} {...props} />;
  return <ResetPasswordForm isPending={status === 'pending'} {...props} />;
}

type StateProps = Omit<ResetPasswordProps, 'status'>;

const NAMES = ['password', 'confirmation'] as const;

function ResetPasswordForm({
  isPending,
  onReset,
  error,
  isSignedIn,
  signInPath,
  appPath,
}: StateProps & { isPending: boolean }) {
  const { formProps, passwords, submit } = useNewPasswordForm<NewPasswordEntries>({
    names: NAMES,
    check: checkNewPassword,
    onSubmit: ({ password }) => onReset(password),
    isPending,
    error,
    rejected: getFieldErrors(error)['newPassword'] ? { password: 'Choose another password.' } : {},
  });
  return (
    <>
      <AuthHeading
        title="Reset your password"
        description="Choose a new password. All devices will then be signed out."
      />
      <form {...formProps} aria-label="Reset your password" className="auth-enter mt-8">
        <NewPasswordFields
          {...passwords}
          label="New password"
          confirmLabel="Confirm new password"
        />
        <SubmitButton {...submit} labels={['Reset password', 'Resetting…', 'Reset']} />
        <p role="status" className="sr-only">
          {isPending ? 'Resetting your password.' : ''}
        </p>
      </form>
      <AuthLink
        question={isSignedIn ? undefined : 'Remembered it?'}
        to={isSignedIn ? appPath : signInPath}
      >
        {isSignedIn ? 'Open Nodewatch' : 'Back to sign in'}
      </AuthLink>
    </>
  );
}

function Changed({ isSignedIn, otherAccount, signInPath, appPath }: StateProps) {
  return (
    <>
      <AuthResult
        title="Password updated"
        description="All devices of this account are signed out. Use your new password from now on."
      />
      <LockSymbol mark="done" />
      <div className="auth-enter mt-8">
        <Button asChild size="lg" className="h-11 w-full text-base">
          {/* Replaced, because this page has nothing more to do. */}
          <Link to={isSignedIn ? appPath : signInPath} replace>
            {isSignedIn ? 'Continue to Nodewatch' : 'Continue to sign in'}
          </Link>
        </Button>
      </div>
      <p
        role="status"
        className="type-small mt-4 min-h-15 text-center text-balance wrap-anywhere text-muted-foreground"
      >
        {otherAccount !== undefined &&
          `This browser is signed in as ${otherAccount}, which is another account. Sign out there first to use the new password.`}
      </p>
    </>
  );
}

function NoLink({
  status,
  isSignedIn,
  signInPath,
  appPath,
  forgotPasswordPath,
}: StateProps & { status: 'invalid' | 'missing' }) {
  return (
    <>
      <NoLinkHeading status={status} />
      <div className="auth-enter mt-8">
        <Button asChild size="lg" className="h-11 w-full text-base">
          <Link to={forgotPasswordPath}>Request a new link</Link>
        </Button>
      </div>
      {/* An answer can get lost after the password was changed. */}
      <AuthLink question="Already changed it?" to={isSignedIn ? appPath : signInPath}>
        {isSignedIn ? 'Open Nodewatch' : 'Back to sign in'}
      </AuthLink>
    </>
  );
}
