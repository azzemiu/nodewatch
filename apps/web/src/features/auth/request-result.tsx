import type { ComponentProps } from 'react';
import { Link, type To } from 'react-router';
import { Button } from '@/components/ui/button';
import { AuthLink } from './auth-link';
import { AuthNotes, AuthResult } from './auth-result';
import { EmailRequestForm, type EmailRequestFormProps } from './email-request-form';
import type { EmailRequestState } from './use-email-request';

export interface RequestResultProps {
  description: string;
  notes: ComponentProps<typeof AuthNotes>['notes'];
  /** As entered. Missing after a reload, because it is kept nowhere. */
  email?: string | undefined;
  request: EmailRequestState;
  /** The words of the button, if the email has another purpose than to verify an address. */
  resend?: Pick<EmailRequestFormProps, 'label' | 'waitLabel' | 'acceptedText'>;
  nextLabel: string;
  nextPath: string;
  /** Opens an empty form. */
  startPath: To;
}

/** Takes the place of a form whose answer may arrive by email. */
export function RequestResult({
  description,
  notes,
  email,
  request,
  resend,
  nextLabel,
  nextPath,
  startPath,
}: RequestResultProps) {
  return (
    <>
      <AuthResult title="Check your email" description={description}>
        <AuthNotes notes={notes} />
      </AuthResult>
      <div className="auth-enter mt-8">
        <Button asChild size="lg" className="h-11 w-full text-base">
          <Link to={nextPath}>{nextLabel}</Link>
        </Button>
      </div>
      <EmailRequestForm
        {...request}
        {...resend}
        email={email}
        className={email ? 'mt-3' : 'mt-8'}
      />
      <AuthLink question="Wrong address?" to={startPath}>
        Start again
      </AuthLink>
    </>
  );
}

export function Address({ email }: { email: string | undefined }) {
  return email ? <strong className="font-medium">{email}</strong> : 'your address';
}
