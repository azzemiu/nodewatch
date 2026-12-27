import { useState } from 'react';
import { useLocation } from 'react-router';
import { ForgotPasswordForm, RecoveryResult } from '@/features/auth/forgot-password';
import { keepReturnTo } from '@/features/auth/return-to';
import { useAcceptedAt, useKeepAcceptance } from '@/features/auth/use-acceptance';
import { useRecoveryRequest } from '@/features/auth/use-email-request';
import { useAuth } from '@/lib/auth/use-auth';
import { usePageTitle } from '@/lib/use-page-title';

/**
 * Has no guard: the notice about a changed password links here, and somebody else can be signed
 * in with this browser.
 */
export function ForgotPasswordPage() {
  const isSignedIn = useAuth().status === 'authenticated';
  const { search } = useLocation();
  const acceptedAt = useAcceptedAt();
  // Only for the result, which shows it once.
  const [email, setEmail] = useState<string>();
  const nextPath = isSignedIn ? '/app' : keepReturnTo('/login', search);
  return acceptedAt === undefined ? (
    <Form isSignedIn={isSignedIn} nextPath={nextPath} onSend={setEmail} />
  ) : (
    <Result
      isSignedIn={isSignedIn}
      nextPath={nextPath}
      startPath={keepReturnTo('/forgot-password', search)}
      email={email}
      acceptedAt={acceptedAt}
    />
  );
}

interface PageProps {
  isSignedIn: boolean;
  nextPath: string;
}

function Form({ onSend, ...props }: PageProps & { onSend: (email: string) => void }) {
  usePageTitle('Forgot your password?');
  const request = useRecoveryRequest();
  useKeepAcceptance(request.isAccepted ? request.settledAt : undefined);
  return (
    <ForgotPasswordForm
      {...props}
      request={{
        ...request,
        // The result follows at once.
        isPending: request.isPending || request.isAccepted,
        onSend: (email) => {
          onSend(email);
          request.onSend(email);
        },
      }}
    />
  );
}

function Result({
  acceptedAt,
  ...props
}: PageProps & { acceptedAt: number; email: string | undefined; startPath: string }) {
  usePageTitle('Check your email');
  return <RecoveryResult {...props} request={useRecoveryRequest(acceptedAt)} />;
}
