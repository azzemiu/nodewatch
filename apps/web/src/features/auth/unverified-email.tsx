import { type ReactNode, useEffect } from 'react';
import { EmailRequestForm } from './email-request-form';
import { useVerificationRequest } from './use-email-request';

interface UnverifiedEmailProps {
  email: string;
  /** Asks for the profile again. */
  onRefresh: () => void;
  /** What the user cannot do yet, and how to change that. */
  children: ReactNode;
}

/** The way to verify an address, for pages that need it. */
export function UnverifiedEmail({ email, onRefresh, children }: UnverifiedEmailProps) {
  const resend = useVerificationRequest();

  // The query notices only when the tab was hidden. With two windows next to each other, the
  // page stays visible while the link is opened.
  useEffect(() => {
    window.addEventListener('focus', onRefresh);
    return () => window.removeEventListener('focus', onRefresh);
  }, [onRefresh]);

  return (
    <>
      <p className="type-small text-muted-foreground">{children}</p>
      <EmailRequestForm {...resend} email={email} className="mt-4 max-w-80" />
    </>
  );
}
