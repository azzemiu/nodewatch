import { NO_LINK_TITLES } from '@/features/auth/no-link-heading';
import { useVerifyEmail } from '@/features/auth/use-account-actions';
import { useEmailLink } from '@/features/auth/use-email-link';
import { useVerificationRequest } from '@/features/auth/use-email-request';
import { VerifyEmail, type VerifyEmailProps } from '@/features/auth/verify-email';
import { useAuth, useCurrentUser } from '@/lib/auth/use-auth';
import { usePageTitle } from '@/lib/use-page-title';

const TITLES: Record<VerifyEmailProps['status'], string> = {
  ready: 'Verify your email address',
  pending: 'Verify your email address',
  done: 'Email verified',
  ...NO_LINK_TITLES,
};

/** Works with and without a signed-in user, so it has no guard. */
export function VerifyEmailPage() {
  const auth = useAuth();
  const { data: user, isFetching } = useCurrentUser();
  const verify = useVerifyEmail();
  const { status, withToken } = useEmailLink('/verify-email', verify);
  const resend = useVerificationRequest();
  usePageTitle(TITLES[status]);

  return (
    <VerifyEmail
      status={status}
      onVerify={() => withToken((token) => void verify.run({ token }))}
      error={verify.error}
      resend={resend}
      isSignedIn={auth.status === 'authenticated'}
      // An answer from before the verification would be wrong.
      account={
        user && !isFetching
          ? { email: user.email, isVerified: user.emailVerifiedAt !== null }
          : undefined
      }
      signInPath="/login"
      appPath="/app"
    />
  );
}
