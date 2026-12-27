import type { RegisterRequest } from '@nodewatch/shared';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { RegisterForm } from '@/features/auth/register-form';
import { RegistrationResult } from '@/features/auth/registration-result';
import { keepReturnTo } from '@/features/auth/return-to';
import { useAcceptedAt, useKeepAcceptance } from '@/features/auth/use-acceptance';
import { useRegister } from '@/features/auth/use-account-actions';
import { useVerificationRequest } from '@/features/auth/use-email-request';
import { usePageTitle } from '@/lib/use-page-title';

/** The form and, in its place, the result. Registration does not sign in. */
export function RegisterPage() {
  const { search } = useLocation();
  // Only for the result, which shows it once.
  const [email, setEmail] = useState<string>();
  const acceptedAt = useAcceptedAt();
  return acceptedAt === undefined ? (
    <Registration search={search} onSend={setEmail} />
  ) : (
    <Result email={email} acceptedAt={acceptedAt} search={search} />
  );
}

function Registration({ search, onSend }: { search: string; onSend: (email: string) => void }) {
  usePageTitle('Create your account');
  const { run, isPending, error, data, settledAt } = useRegister();
  const isAccepted = data !== undefined;
  useKeepAcceptance(isAccepted ? settledAt : undefined);

  const send = (request: RegisterRequest) => {
    onSend(request.email);
    void run(request);
  };
  return (
    <RegisterForm
      onSubmit={send}
      isPending={isPending || isAccepted}
      error={error}
      signInPath={keepReturnTo('/login', search)}
    />
  );
}

interface ResultProps {
  email: string | undefined;
  acceptedAt: number;
  search: string;
}

function Result({ email, acceptedAt, search }: ResultProps) {
  usePageTitle('Check your email');
  // The registration may have sent the first message.
  const request = useVerificationRequest(acceptedAt);
  return (
    <RegistrationResult
      email={email}
      request={request}
      nextPath={keepReturnTo('/login', search)}
      startPath={keepReturnTo('/register', search)}
    />
  );
}
