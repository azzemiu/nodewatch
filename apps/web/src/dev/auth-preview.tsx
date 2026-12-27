import './showcase.css';
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { SignInForm } from '@/features/auth/sign-in-form';
import { ApiError } from '@/lib/api/api-error';
import { usePageTitle } from '@/lib/use-page-title';
import { failure, restart, type } from './preview-parts';
import { RECOVERY_STATES, RecoveryPreview } from './recovery-preview';
import { REGISTER_STATES, RegisterPreview } from './register-preview';
import { VERIFY_STATES, VerifyPreview } from './verify-preview';

interface PreviewState {
  label: string;
  /** Fills in invented values. */
  isFilled?: boolean;
  email?: string;
  hasFocus?: boolean;
  isSent?: boolean;
  isPending?: boolean;
  isDone?: boolean;
  error?: unknown;
  /** The result of an attempt in this state. */
  then?: 'rejected' | 'signed-in';
}

const REJECTED = failure(401, 'INVALID_CREDENTIALS');

/** The keys are the values of `?state=`. */
const STATES: Record<string, PreviewState> = {
  try: { label: 'Try it, accepted', then: 'signed-in' },
  'try-rejected': { label: 'Try it, rejected', then: 'rejected' },
  filled: { label: 'Filled in', isFilled: true, then: 'signed-in' },
  focused: { label: 'Focused', hasFocus: true, then: 'signed-in' },
  missing: { label: 'Missing entries', isSent: true, then: 'signed-in' },
  invalid: {
    label: 'Invalid address',
    isFilled: true,
    email: 'sam@example',
    isSent: true,
    then: 'signed-in',
  },
  loading: { label: 'Loading', isFilled: true, isPending: true },
  rejected: { label: 'Wrong password', isFilled: true, error: REJECTED, then: 'signed-in' },
  blocked: {
    label: 'Disabled, too many attempts',
    isFilled: true,
    error: failure(429, 'RATE_LIMITED', 90),
  },
  offline: {
    label: 'No connection',
    isFilled: true,
    error: new ApiError('network', 'network'),
    then: 'signed-in',
  },
  done: { label: 'Signed in', isFilled: true, isDone: true },
};

function Preview({
  isFilled,
  email = 'sam@example.com',
  hasFocus,
  isSent,
  isPending,
  isDone,
  error,
  then,
}: PreviewState) {
  const box = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState<Pick<PreviewState, 'isPending' | 'isDone' | 'error'>>({
    isPending,
    isDone,
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (isFilled) {
      type(box.current, 'email', email);
      type(box.current, 'password', 'invented-value');
    }
    if (hasFocus) box.current?.querySelector<HTMLElement>('[name=email]')?.focus();
    if (isSent) box.current?.querySelector('form')?.requestSubmit();
    // Afterwards, because the form takes every entry for a correction.
    if (error) timer.current = setTimeout(() => setAttempt({ error: restart(error) }), 0);
    return () => clearTimeout(timer.current);
  }, [isFilled, email, hasFocus, isSent, error]);
  return (
    <div ref={box} className="contents">
      <SignInForm
        {...attempt}
        // The values are ignored. Nothing leaves this page.
        onSubmit={() => {
          setAttempt({ isPending: true, isDone: false, error: undefined });
          timer.current = setTimeout(
            () =>
              setAttempt({
                isPending: false,
                isDone: then === 'signed-in',
                error: then === 'rejected' ? failure(401, 'INVALID_CREDENTIALS') : undefined,
              }),
            1800,
          );
        }}
        forgotPasswordPath="?state=forgot"
        createAccountPath="?state=register"
      />
    </div>
  );
}

/**
 * The pages around an account with invented results. Only for development, and it sends no
 * requests.
 * `?bar=off` hides the bar, for pictures.
 */
export function AuthPreview() {
  usePageTitle('Account preview');
  const [search, setSearch] = useSearchParams();
  const name = search.get('state') ?? 'try';
  const registration = REGISTER_STATES[name];
  const verification = VERIFY_STATES[name];
  const recovery = RECOVERY_STATES[name];
  const state = STATES[name] ?? STATES['try']!;
  return (
    <>
      {registration ? (
        <RegisterPreview key={name} state={registration} />
      ) : verification ? (
        <VerifyPreview key={name} state={verification} />
      ) : recovery ? (
        <RecoveryPreview key={name} state={recovery} />
      ) : (
        <Preview key={name} {...state} />
      )}
      {search.get('bar') !== 'off' && (
        <section
          aria-label="Preview"
          className="type-small fixed right-2 bottom-2 z-overlay flex items-center text-muted-foreground sm:right-4 sm:bottom-4"
        >
          {/* On phones only an icon, so that nothing of the page is covered. */}
          <label className="relative flex h-9 items-center gap-2 rounded-md px-2 hover:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center">
            <span className="sr-only">State</span>
            <span aria-hidden="true" className="max-sm:hidden">
              Preview: {(registration ?? verification ?? recovery ?? state).label}
            </span>
            <SlidersHorizontal aria-hidden="true" className="size-4" />
            <select
              title="Choose a state. Nothing is sent or stored."
              value={name}
              onChange={({ target }) => setSearch({ state: target.value })}
              className="absolute inset-0 cursor-pointer bg-popover text-popover-foreground opacity-0"
            >
              {Object.entries({
                'Sign in': STATES,
                Registration: REGISTER_STATES,
                'Email verification': VERIFY_STATES,
                'Password recovery': RECOVERY_STATES,
              }).map(([group, states]) => (
                <optgroup key={group} label={group}>
                  {Object.entries(states).map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </section>
      )}
    </>
  );
}
