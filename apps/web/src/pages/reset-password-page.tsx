import { NO_LINK_TITLES } from '@/features/auth/no-link-heading';
import { ResetPassword, type ResetPasswordProps } from '@/features/auth/reset-password';
import { useResetPassword } from '@/features/auth/use-account-actions';
import { useEmailLink } from '@/features/auth/use-email-link';
import { useAuth, useCurrentUser } from '@/lib/auth/use-auth';
import { usePageTitle } from '@/lib/use-page-title';

const TITLES: Record<ResetPasswordProps['status'], string> = {
  ready: 'Reset your password',
  pending: 'Reset your password',
  done: 'Password updated',
  ...NO_LINK_TITLES,
};

/**
 * Works with and without a signed-in user, so it has no guard. `useAuth` lets the action notice
 * that the session of this browser has ended, and tell the other tabs.
 */
export function ResetPasswordPage() {
  const isSignedIn = useAuth().status === 'authenticated';
  const { data: user } = useCurrentUser();
  const reset = useResetPassword();
  const { status, withToken } = useEmailLink('/reset-password', reset);
  usePageTitle(TITLES[status]);
  return (
    <ResetPassword
      status={status}
      onReset={(newPassword) => withToken((token) => void reset.run({ token, newPassword }))}
      error={reset.error}
      isSignedIn={isSignedIn}
      otherAccount={user && user.id === reset.data?.otherUserId ? user.email : undefined}
      signInPath="/login"
      appPath="/app"
      forgotPasswordPath="/forgot-password"
    />
  );
}
