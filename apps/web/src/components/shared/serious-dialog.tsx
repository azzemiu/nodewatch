import { type ComponentProps, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { FormField } from '@/components/form/form-field';
import { FormMessage } from '@/components/form/form-message';
import { PasswordField } from '@/components/form/password-field';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { RoomyButton } from './roomy-button';
import { ApiError } from '@/lib/api/api-error';
import { useFailure } from '@/lib/use-failure';
import { useReturnFocus } from '@/lib/use-return-focus';
import type { SeriousAction } from '@/lib/use-serious-action';
import { normalizeWorkspaceName } from '@/lib/workspaces/workspace-rules';

/*
 * For the few changes that need the password: transferring, deleting and restoring. The entries
 * stay in their fields and are read when the form is sent. They are never part of the state.
 */

interface SeriousDialogProps {
  isOpen: boolean;
  onClose: () => void;
  isPending: boolean;
  title: string;
  /** What happens, and what does not. */
  description: ReactNode;
  children: ReactNode;
}

/** Stays open until the result is known. Clicks beside it do not close it. */
export function SeriousDialog({
  isOpen,
  onClose,
  isPending,
  title,
  description,
  children,
}: SeriousDialogProps) {
  const focus = useReturnFocus();
  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next && !isPending) onClose();
      }}
    >
      <AlertDialogContent
        tabIndex={-1}
        aria-busy={isPending}
        className="outline-none"
        onOpenAutoFocus={(event) => {
          focus.onOpenAutoFocus();
          // Neither a field, which would open the keyboard of a phone above the consequences, nor
          // a button at the end, which could scroll them away.
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus({ preventScroll: true });
        }}
        onCloseAutoFocus={focus.onCloseAutoFocus}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2 wrap-anywhere">{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {children}
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The buttons of a dialog. The main action comes last, and first on phones. */
export const DialogActions = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>
);

interface SeriousFormProps {
  /** Names the action for screen readers and on the button, such as "Delete workspace". */
  action: string;
  pendingAction: string;
  isDestructive?: boolean;
  /** The current name, if it has to be typed. */
  workspaceName?: string;
  /** The address of the account, so that password managers know which password is meant. */
  email: string | undefined;
  state: SeriousAction;
  /** False as soon as the dialog closes, even while it can still be seen. */
  isOpen: boolean;
  /** Why this is not possible any more. */
  obstacle?: string | undefined;
  onConfirm: (entries: { workspaceName: string; currentPassword: string }) => void;
  onCancel: () => void;
}

const hasCode = (error: unknown, code: string) => error instanceof ApiError && error.code === code;

/** Asks for the name of the workspace and the password, and says why an attempt failed. */
export function SeriousForm({ obstacle, ...props }: SeriousFormProps) {
  const { state, isOpen, onCancel } = props;
  // Nothing may be sent again before it is known what the last attempt did.
  if (state.isUnknown) {
    return (
      <>
        <FormMessage
          role="alert"
          isError
          text="The answer of the server got lost, so nobody knows yet whether this worked. Check it before you do anything else."
        />
        <DialogActions>
          <RoomyButton variant="outline" onClick={onCancel}>
            Close
          </RoomyButton>
          <RoomyButton onClick={() => isOpen && state.lookAgain()}>Check the result</RoomyButton>
        </DialogActions>
      </>
    );
  }
  if (obstacle !== undefined && !state.isPending) {
    return (
      <>
        <FormMessage role="alert" isError text={obstacle} />
        <DialogActions>
          <RoomyButton variant="outline" onClick={onCancel}>
            Close
          </RoomyButton>
        </DialogActions>
      </>
    );
  }
  return <Fields {...props} />;
}

function Fields({
  action,
  pendingAction,
  isDestructive = false,
  workspaceName,
  email,
  state: { isPending, error },
  isOpen,
  onConfirm,
  onCancel,
}: Omit<SeriousFormProps, 'obstacle'>) {
  const form = useRef<HTMLFormElement>(null);
  const [isVisible, setVisible] = useState(false);
  const [problems, setProblems] = useState<{ name?: string; password?: string }>({});
  // An error of the API disappears as soon as the user corrects something.
  const [corrected, setCorrected] = useState<unknown>();
  const failure = useFailure(error);
  const isBlocked = failure.seconds > 0;
  const isShown = !isPending && (corrected !== error || isBlocked);
  const isWrongPassword = hasCode(error, 'INVALID_CURRENT_PASSWORD');
  const isWrongName = hasCode(error, 'CONFIRMATION_MISMATCH');

  // Also while the dialog fades, when it could still be read.
  useLayoutEffect(() => {
    if (!isOpen) form.current?.reset();
  }, [isOpen]);
  useLayoutEffect(() => {
    if (!isWrongPassword && !isWrongName) return;
    const name = isWrongPassword ? 'current-password' : 'confirm-name';
    const field = form.current?.querySelector<HTMLInputElement>(`[name=${name}]`);
    field?.focus();
    field?.select();
  }, [isWrongPassword, isWrongName, error]);

  const read = () => {
    const data = new FormData(form.current ?? undefined);
    const text = (name: string) => {
      const value = data.get(name);
      return typeof value === 'string' ? value : '';
    };
    return {
      workspaceName: normalizeWorkspaceName(text('confirm-name')),
      currentPassword: text('current-password'),
    };
  };
  const check = (entries: ReturnType<typeof read>) => ({
    ...(workspaceName !== undefined &&
      entries.workspaceName !== workspaceName && {
        name:
          entries.workspaceName === ''
            ? 'Enter the name of the workspace.'
            : 'This does not match. Capital letters count.',
      }),
    ...(entries.currentPassword === '' && { password: 'Enter your password.' }),
  });

  const submit: ComponentProps<'form'>['onSubmit'] = (event) => {
    event.preventDefault();
    // It can still be sent while it closes, for example with a key that is held.
    if (!isOpen || isPending || isBlocked) return;
    const entries = read();
    const next = check(entries);
    setProblems(next);
    const first = next.name ? 'confirm-name' : next.password ? 'current-password' : undefined;
    if (first) {
      form.current?.querySelector<HTMLInputElement>(`[name=${first}]`)?.focus();
      return;
    }
    // Password managers only recognize a hidden password.
    setVisible(false);
    setCorrected(undefined);
    onConfirm(entries);
  };

  const text = isShown ? failure.text : undefined;
  return (
    <form
      ref={form}
      // The browser would show its own messages, in its own language.
      noValidate
      method="post"
      aria-label={action}
      onSubmit={submit}
      onKeyDown={(event) => {
        // A key that is held would send the form again after each failure.
        if (event.key === 'Enter' && event.repeat) event.preventDefault();
      }}
      onChange={() => {
        const now = check(read());
        // Solved problems disappear at once. New ones wait for the next attempt.
        setProblems((before) => ({
          ...(before.name && now.name && { name: before.name }),
          ...(before.password && now.password && { password: before.password }),
        }));
        setCorrected(error);
      }}
    >
      {email !== undefined && (
        <input
          type="email"
          autoComplete="username"
          value={email}
          readOnly
          hidden
          aria-hidden="true"
          tabIndex={-1}
        />
      )}
      {workspaceName !== undefined && (
        <>
          <p className="type-small mb-4 wrap-anywhere text-muted-foreground">
            To confirm, enter{' '}
            <strong className="font-medium whitespace-pre-wrap text-foreground">
              {workspaceName}
            </strong>{' '}
            and your password.
          </p>
          <FormField
            name="confirm-name"
            label="Name of the workspace"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            required
            readOnly={isPending}
            error={problems.name ?? (isWrongName ? text : undefined)}
          />
        </>
      )}
      <PasswordField
        name="current-password"
        label="Your password"
        autoComplete="current-password"
        enterKeyHint="done"
        required
        readOnly={isPending}
        isVisible={isVisible}
        onVisibleChange={setVisible}
        error={problems.password ?? (isWrongPassword ? text : undefined)}
        formError={isWrongPassword || isWrongName ? undefined : text}
        isLast
      />
      <DialogActions>
        <RoomyButton
          variant="outline"
          aria-disabled={isPending || undefined}
          onClick={() => !isPending && onCancel()}
        >
          Cancel
        </RoomyButton>
        <RoomyButton
          type="submit"
          variant={isDestructive ? 'destructive' : 'default'}
          isLoading={isPending}
          aria-disabled={isBlocked || undefined}
        >
          {isPending ? pendingAction : action}
        </RoomyButton>
      </DialogActions>
    </form>
  );
}
