import { KeyRound, MailCheck, MailQuestionMark } from 'lucide-react';
import { AuthHeading } from './auth-heading';
import { AuthLink } from './auth-link';
import { EmailRequestForm } from './email-request-form';
import { Address, RequestResult, type RequestResultProps } from './request-result';
import type { EmailRequestState } from './use-email-request';

interface ForgotPasswordFormProps {
  request: EmailRequestState;
  isSignedIn: boolean;
  /** Where signing in or, for a signed-in user, the application is. */
  nextPath: string;
}

/** Asks for the address. `RecoveryResult` takes its place. */
export function ForgotPasswordForm({ request, isSignedIn, nextPath }: ForgotPasswordFormProps) {
  return (
    <>
      <AuthHeading
        title="Forgot your password?"
        description="Enter your email address to get a link for a new one."
      />
      <EmailRequestForm
        {...request}
        label="Send reset link"
        isPrimary
        className="auth-enter mt-8"
      />
      <AuthLink question={isSignedIn ? undefined : 'Remembered it?'} to={nextPath}>
        {isSignedIn ? 'Open Nodewatch' : 'Back to sign in'}
      </AuthLink>
    </>
  );
}

type RecoveryResultProps = Pick<
  RequestResultProps,
  'email' | 'request' | 'nextPath' | 'startPath'
> & { isSignedIn: boolean };

/** The answer is the same for all addresses, so nothing here may say that an email was sent. */
export function RecoveryResult({ isSignedIn, ...props }: RecoveryResultProps) {
  return (
    <RequestResult
      {...props}
      description="Your request was received."
      resend={{
        label: 'Resend reset link',
        waitLabel: 'Resend link',
        acceptedText:
          'If this address has an account, we’ll send a new link. Only the newest one works.',
      }}
      nextLabel={isSignedIn ? 'Open Nodewatch' : 'Back to sign in'}
      notes={[
        {
          key: 'link',
          Icon: MailCheck,
          text: (
            <>
              If <Address email={props.email} /> has an account, we’ll send a link there. Open it
              soon to choose a new password.
            </>
          ),
        },
        {
          key: 'nothing',
          Icon: MailQuestionMark,
          text: 'Nothing after a few minutes? Look in your spam folder, or try another address.',
        },
        {
          key: 'unchanged',
          Icon: KeyRound,
          text: 'Until you use the link, your password stays the same.',
        },
      ]}
    />
  );
}
