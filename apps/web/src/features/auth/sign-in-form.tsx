import type { LoginRequest } from '@nodewatch/shared';
import { type ComponentProps, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '@/lib/api/api-error';
import { checkEmail, INVALID_EMAIL } from '@/lib/check-email';
import { getFieldErrors } from '@/lib/describe-error';
import { AuthHeading } from './auth-heading';
import { AuthLink } from './auth-link';
import { FormField } from '@/components/form/form-field';
import { PasswordField } from '@/components/form/password-field';
import { SubmitButton } from '@/components/form/submit-button';
import { useFailure } from '@/lib/use-failure';

interface SignInFormProps {
  onSubmit: (credentials: LoginRequest) => void;
  isPending?: boolean;
  /** Signed in, while the next page is loading. */
  isDone?: boolean;
  /** What `useSignIn` returns. */
  error?: unknown;
  /** Below the title. For example, why the user has to sign in again. */
  description?: string;
  /** Leave out a path until its page exists. The link then does not appear. */
  forgotPasswordPath?: string;
  createAccountPath?: string;
}

const NO_PASSWORD = 'Enter your password.';

/**
 * Collects and checks the credentials, and leaves the rest to the page. The values stay in the
 * fields and are read when the form is sent. They are never part of the state.
 */
export function SignInForm({
  onSubmit,
  isPending = false,
  isDone = false,
  error,
  description = 'Enter your account details to continue.',
  forgotPasswordPath,
  createAccountPath,
}: SignInFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [problems, setProblems] = useState<{ email?: string; password?: string }>({});
  // An error of the API disappears as soon as the user corrects something.
  const [corrected, setCorrected] = useState<unknown>();
  const failure = useFailure(error);
  const isBlocked = failure.seconds > 0;
  const isBusy = isPending || isDone;
  const isRejected = error instanceof ApiError && error.code === 'INVALID_CREDENTIALS';
  const rejected = getFieldErrors(error);
  const isOpen = !isBusy && corrected !== error;
  const emailProblem = problems.email ?? (rejected['email'] && isOpen ? INVALID_EMAIL : undefined);
  // Waiting is necessary, whatever the user changes.
  const formError = !isBusy && (isOpen || isBlocked) ? failure.text : undefined;

  // Mostly it is the password, and the message is read together with the field. Before the form
  // can be used again, so that the selection never hits what somebody types.
  useLayoutEffect(() => {
    if (!isRejected) return;
    const field = form.current?.querySelector<HTMLInputElement>('[name=password]');
    field?.focus();
    field?.select();
  }, [isRejected, error]);

  const read = () => {
    const data = new FormData(form.current ?? undefined);
    const text = (name: string) => {
      const value = data.get(name);
      return typeof value === 'string' ? value : '';
    };
    return { email: text('email').trim(), password: text('password') };
  };

  const onChange: ComponentProps<'form'>['onChange'] = () => {
    const { email, password } = read();
    const next = { email: checkEmail(email) === undefined, password: password !== '' };
    // New problems wait for the next attempt, but solved ones disappear at once.
    setProblems((before) => {
      const isSolved = (next.email && before.email) || (next.password && before.password);
      if (!isSolved) return before;
      return {
        ...(!next.email && before.email && { email: before.email }),
        ...(!next.password && before.password && { password: before.password }),
      };
    });
    setCorrected(error);
  };

  const submit: ComponentProps<'form'>['onSubmit'] = (event) => {
    event.preventDefault();
    if (isBusy || isBlocked) return;
    const { email, password } = read();
    const emailText = checkEmail(email);
    const next = {
      ...(emailText && { email: emailText }),
      ...(password === '' && { password: NO_PASSWORD }),
    };
    setProblems(next);
    const first = next.email ? 'email' : next.password ? 'password' : undefined;
    if (first) {
      form.current?.querySelector<HTMLInputElement>(`[name=${first}]`)?.focus();
      return;
    }
    // Password managers only recognize a hidden password.
    setIsVisible(false);
    onSubmit({ email, password });
  };

  return (
    <>
      <AuthHeading title="Sign in to Nodewatch" description={description} />
      <form
        ref={form}
        // The browser would show its own messages, in its own language.
        noValidate
        method="post"
        aria-label="Sign in"
        onSubmit={submit}
        onChange={onChange}
        className="auth-enter mt-8"
      >
        <FormField
          name="email"
          label="Email address"
          type="email"
          // Tells password managers which account this is.
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          required
          readOnly={isBusy}
          error={emailProblem}
        />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="current-password"
          enterKeyHint="go"
          required
          readOnly={isBusy}
          error={problems.password}
          formError={formError}
          isLast
          isVisible={isVisible}
          onVisibleChange={setIsVisible}
          aside={
            forgotPasswordPath !== undefined && (
              <Link
                to={forgotPasswordPath}
                className="type-small flex h-7 items-center rounded-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline pointer-coarse:h-11"
              >
                Forgot password?
              </Link>
            )
          }
        />
        <SubmitButton
          state={isDone ? 'done' : isPending ? 'pending' : isBlocked ? 'blocked' : 'ready'}
          labels={['Sign in', 'Signing in…', 'Signed in']}
          wait={{ label: 'Try again', seconds: failure.seconds }}
        />
        <p role="status" className="sr-only">
          {isDone ? 'Signed in.' : isPending ? 'Signing in.' : ''}
        </p>
      </form>
      {createAccountPath !== undefined && (
        <AuthLink question="New to Nodewatch?" to={createAccountPath}>
          Create an account
        </AuthLink>
      )}
    </>
  );
}
