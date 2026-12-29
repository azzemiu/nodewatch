import { type ComponentProps, useRef, useState } from 'react';
import { checkEmail, INVALID_EMAIL } from '@/lib/check-email';
import { getFieldErrors } from '@/lib/describe-error';
import { cn } from '@/lib/utils';
import { FormField } from '@/components/form/form-field';
import { FormMessage } from '@/components/form/form-message';
import { SubmitButton } from '@/components/form/submit-button';
import { useCountdown } from '@/lib/use-countdown';
import { useFailure } from '@/lib/use-failure';

export interface EmailRequestFormProps {
  onSend: (email: string) => void;
  /** Without an address, the form asks for one. */
  email?: string | undefined;
  label?: string;
  /** Shorter, because the remaining time follows. */
  waitLabel?: string;
  /** Must say neither whether there is an account nor that a message was sent. */
  acceptedText?: string;
  isPending?: boolean;
  isAccepted?: boolean;
  error?: unknown;
  /** The API ignores requests for the same address before this time, in milliseconds. */
  until?: number | undefined;
  /** The main action of its page. */
  isPrimary?: boolean;
  className?: string;
}

const NEW_LINK =
  'If this address needs to be verified, we’ll send a new link. Only the newest one works.';

/** Requests an email with a link. The answer is the same for all addresses. */
export function EmailRequestForm({
  onSend,
  email,
  label = 'Resend verification email',
  waitLabel = 'Resend email',
  acceptedText = NEW_LINK,
  isPending = false,
  isAccepted = false,
  error,
  until,
  isPrimary = false,
  className,
}: EmailRequestFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const pause = useCountdown(until);
  const failure = useFailure(error);
  const [problem, setProblem] = useState<string>();
  const [sentTo, setSentTo] = useState<string>();
  // The answer belongs to the address that was sent, and disappears with a correction.
  const [isCorrected, setIsCorrected] = useState(false);
  // Counts for all addresses, unlike the pause, so a corrected one can then be sent at once.
  const isRejected = failure.seconds > 0;
  const isBlocked = isRejected || (pause > 0 && !isCorrected);
  const isOpen = !isPending && (!isCorrected || isRejected);
  const problemOfForm = isOpen ? failure.text : undefined;
  const success = isOpen && isAccepted ? acceptedText : undefined;

  const read = () => {
    const value = new FormData(form.current ?? undefined).get('email');
    return email ?? (typeof value === 'string' ? value.trim() : '');
  };
  const onChange = () => {
    const entry = read();
    setProblem((before) => (checkEmail(entry) === before ? before : undefined));
    // Without an earlier request here, nobody knows which address the pause belongs to.
    setIsCorrected(sentTo !== undefined && entry.toLowerCase() !== sentTo);
  };
  const submit: ComponentProps<'form'>['onSubmit'] = (event) => {
    event.preventDefault();
    if (isPending || isBlocked) return;
    const entry = read();
    const next = checkEmail(entry);
    setProblem(next);
    if (next) {
      form.current?.querySelector('input')?.focus();
      return;
    }
    setSentTo(entry.toLowerCase());
    setIsCorrected(false);
    onSend(entry);
  };

  const button = (
    <SubmitButton
      state={isPending ? 'pending' : isBlocked ? 'blocked' : 'ready'}
      labels={[label, 'Sending…', 'Sent']}
      wait={
        isRejected
          ? { label: 'Try again', seconds: failure.seconds }
          : { label: waitLabel, seconds: pause }
      }
      variant={isPrimary ? 'default' : 'outline'}
    />
  );
  return (
    <form
      ref={form}
      noValidate
      method="post"
      aria-label={label}
      onSubmit={submit}
      onChange={onChange}
      className={className}
    >
      {email === undefined ? (
        <>
          <FormField
            name="email"
            label="Email address"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            required
            readOnly={isPending}
            error={
              problem ?? (isOpen && getFieldErrors(error)['email'] ? INVALID_EMAIL : undefined)
            }
            formError={problemOfForm}
            hint={success}
            isLast
          />
          {button}
        </>
      ) : (
        <>
          {button}
          <div className={cn('grid', isPrimary ? 'min-h-14' : 'min-h-12')}>
            <FormMessage role="alert" isError text={problemOfForm} />
            <FormMessage role="status" text={success} />
          </div>
        </>
      )}
      <p role="status" className="sr-only">
        {isPending ? 'Sending your request.' : ''}
      </p>
    </form>
  );
}
