import type { RegisterRequest } from '@nodewatch/shared';
import { INVALID_EMAIL } from '@/lib/check-email';
import { getFieldErrors } from '@/lib/describe-error';
import { checkRegistration, type RegistrationEntries } from './account-rules';
import { AuthHeading } from './auth-heading';
import { AuthLink } from './auth-link';
import { FormField } from '@/components/form/form-field';
import { NewPasswordFields } from './new-password-fields';
import { SubmitButton } from '@/components/form/submit-button';
import { useNewPasswordForm } from './use-new-password-form';

interface RegisterFormProps {
  onSubmit: (data: RegisterRequest) => void;
  isPending?: boolean;
  /** What `useRegister` returns. */
  error?: unknown;
  signInPath: string;
}

/** In the order of the form. */
const NAMES = ['firstName', 'lastName', 'email', 'password', 'confirmation'] as const;

/** For entries that only the API rejects. Its own texts are for developers. */
const REJECTED = {
  firstName: 'Check your first name.',
  lastName: 'Check your last name.',
  email: INVALID_EMAIL,
  password: 'Choose another password.',
};

/** Collects and checks the details of a new account. */
export function RegisterForm({
  onSubmit,
  isPending = false,
  error,
  signInPath,
}: RegisterFormProps) {
  const rejected = getFieldErrors(error);
  const { formProps, field, passwords, submit } = useNewPasswordForm<RegistrationEntries>({
    names: NAMES,
    check: checkRegistration,
    onSubmit: ({ firstName, lastName, email, password }) =>
      onSubmit({ firstName, lastName, email, password }),
    isPending,
    error,
    rejected: Object.fromEntries(
      Object.entries(REJECTED).filter(([name]) => rejected[name] !== undefined),
    ),
  });

  return (
    <>
      <AuthHeading title="Create your account" description="Enter your details to get started." />
      <form {...formProps} aria-label="Create your account" className="auth-enter mt-8">
        <div className="grid gap-x-3 min-[26rem]:grid-cols-2">
          <FormField
            {...field('firstName')}
            label="First name"
            autoComplete="given-name"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="next"
          />
          <FormField
            {...field('lastName')}
            label="Last name"
            autoComplete="family-name"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="next"
          />
        </div>
        <FormField
          {...field('email')}
          label="Email address"
          type="email"
          // Password managers save the new password for this account.
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
        />
        <NewPasswordFields {...passwords} label="Password" confirmLabel="Confirm password" />
        <SubmitButton {...submit} labels={['Create account', 'Sending…', 'Sent']} />
        <p role="status" className="sr-only">
          {isPending ? 'Sending your details.' : ''}
        </p>
      </form>
      <AuthLink question="Already have an account?" to={signInPath}>
        Sign in
      </AuthLink>
    </>
  );
}
