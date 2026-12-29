import { Link } from 'react-router';
import { FormMessage } from '@/components/form/form-message';
import { PasswordField } from '@/components/form/password-field';
import { SubmitButton } from '@/components/form/submit-button';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api/api-error';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { describeError, getFieldErrors } from '@/lib/describe-error';
import { type ChangedPasswordEntries, checkChangedPassword } from './account-rules';
import { NewPasswordFields } from './new-password-fields';
import { useChangePassword } from './use-account-actions';
import { useNewPasswordForm } from './use-new-password-form';

const NAMES = ['currentPassword', 'password', 'confirmation'] as const;

/** Texts for the two entries that only the API can judge. */
function describeRejection(error: unknown) {
  const code = error instanceof ApiError ? error.code : undefined;
  const text = describeError(error) ?? '';
  if (code === 'INVALID_CURRENT_PASSWORD') return { currentPassword: text };
  if (code === 'PASSWORD_UNCHANGED') return { password: text };
  return getFieldErrors(error)['newPassword'] ? { password: 'Choose another password.' } : {};
}

/** Signs out everywhere when it works, so the page after it is the one for signing in. */
export function ChangePasswordForm({ forgotPasswordPath }: { forgotPasswordPath: string }) {
  const change = useChangePassword();
  const { data: user } = useCurrentUser({ sharesRecent: true });
  const { formProps, passwordField, passwords, submit } =
    useNewPasswordForm<ChangedPasswordEntries>({
      names: NAMES,
      check: checkChangedPassword,
      onSubmit: ({ currentPassword, password }) =>
        change.run(undefined, { currentPassword, newPassword: password }),
      isPending: change.isPending,
      error: change.error,
      rejected: describeRejection(change.error),
    });
  // The entries are gone, and nothing may be sent before it is known what the last attempt did.
  if (change.isUnknown) {
    return (
      <>
        <FormMessage
          role="alert"
          isError
          text="The answer of the server got lost, so nobody knows yet whether your password was changed."
        />
        <Button className="mt-3 pointer-coarse:h-11" onClick={change.lookAgain}>
          Check the result
        </Button>
      </>
    );
  }
  return (
    <form {...formProps} aria-label="Change your password" className="max-w-sm">
      <input
        type="email"
        autoComplete="username"
        value={user?.email ?? ''}
        readOnly
        hidden
        tabIndex={-1}
      />
      <PasswordField
        {...passwordField('currentPassword')}
        label="Current password"
        toggles="current password"
        autoComplete="current-password"
        enterKeyHint="next"
        aside={
          <Link
            to={forgotPasswordPath}
            className="type-small flex h-7 items-center rounded-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline pointer-coarse:h-11"
          >
            Forgot it?
          </Link>
        }
      />
      <NewPasswordFields {...passwords} label="New password" confirmLabel="Confirm new password" />
      <SubmitButton {...submit} labels={['Change password', 'Changing…', 'Changed']} />
      <p role="status" className="sr-only">
        {change.isPending ? 'Changing your password.' : ''}
      </p>
    </form>
  );
}
