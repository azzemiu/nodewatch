import { type ReactNode, useEffect } from 'react';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { EmailRequestForm } from './email-request-form';
import { useConfirmationRequest, useVerificationRequest } from './use-email-request';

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

  useRefreshOnFocus(onRefresh);

  return (
    <>
      <p className="type-small text-muted-foreground">{children}</p>
      <EmailRequestForm {...resend} email={email} className="mt-4 max-w-80" />
    </>
  );
}

interface UnconfirmedEmailProps {
  /** Asks again for what needs the confirmation. */
  onRefresh: () => void;
  /** What the confirmation is needed for. */
  children: ReactNode;
}

/** The way to prove a verified address again, which some invitations need. */
export function UnconfirmedEmail({ onRefresh, children }: UnconfirmedEmailProps) {
  const { data: user } = useCurrentUser({ sharesRecent: true });
  const request = useConfirmationRequest();
  useRefreshOnFocus(onRefresh);
  return (
    <>
      <p className="type-small text-muted-foreground">{children}</p>
      {user && (
        <EmailRequestForm
          {...request}
          email={user.email}
          label="Send confirmation email"
          waitLabel="Send again"
          acceptedText={`Open the link in the email to ${user.email}. This page then continues by itself.`}
          className="mt-4 max-w-80"
        />
      )}
    </>
  );
}

/**
 * Queries notice only when the tab was hidden. With two windows next to each other, the page
 * stays visible while the link is opened.
 */
function useRefreshOnFocus(onRefresh: () => void): void {
  useEffect(() => {
    window.addEventListener('focus', onRefresh);
    return () => window.removeEventListener('focus', onRefresh);
  }, [onRefresh]);
}
