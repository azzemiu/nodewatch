import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { keepReturnTo } from '@/features/auth/return-to';
import { SignInForm } from '@/features/auth/sign-in-form';
import { useSignIn } from '@/features/auth/use-account-actions';
import { useAuth } from '@/lib/auth/use-auth';
import { usePageTitle } from '@/lib/use-page-title';

const NOTICES = {
  'signed-out': 'You have signed out.',
  'password-changed': 'Your password was changed. Sign in with the new one.',
  expired: 'Your session has ended. Sign in again.',
};

/** `GuestOnly` leads on as soon as the user is signed in. */
export function LoginPage() {
  usePageTitle('Sign in');
  const auth = useAuth();
  const signIn = useSignIn();
  const { search } = useLocation();
  const reason = auth.status === 'unauthenticated' ? auth.reason : undefined;

  // The next page is then ready when the API answers. Without it, the router loads it later.
  useEffect(() => {
    Promise.all([import('@/layouts/app/app-layout'), import('./app-entry-page')]).catch(() => {});
  }, []);

  return (
    <SignInForm
      onSubmit={(credentials) => void signIn.run(credentials)}
      isPending={signIn.isPending}
      isDone={auth.status === 'authenticated'}
      error={signIn.error}
      forgotPasswordPath={keepReturnTo('/forgot-password', search)}
      createAccountPath={keepReturnTo('/register', search)}
      {...(reason && { description: NOTICES[reason] })}
    />
  );
}
