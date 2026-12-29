import { PasswordField } from '@/components/form/password-field';
import { PasswordRequirement } from './password-requirement';
import type { useNewPasswordForm } from './use-new-password-form';

type NewPasswordFieldsProps = ReturnType<typeof useNewPasswordForm>['passwords'] & {
  label: string;
  confirmLabel: string;
};

/** The last two fields of a form with `useNewPasswordForm`. Below them are its errors. */
export function NewPasswordFields({
  password,
  confirmation,
  length,
  isConfirmed,
  formError,
  label,
  confirmLabel,
}: NewPasswordFieldsProps) {
  return (
    <>
      <PasswordField
        {...password}
        label={label}
        autoComplete="new-password"
        enterKeyHint="next"
        requirement={<PasswordRequirement length={length} />}
      />
      <PasswordField
        {...confirmation}
        label={confirmLabel}
        toggles="password confirmation"
        autoComplete="new-password"
        enterKeyHint="go"
        hint={isConfirmed ? 'The passwords match.' : undefined}
        formError={formError}
        isLast
      />
    </>
  );
}
