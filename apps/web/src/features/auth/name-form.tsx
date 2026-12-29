import type { UpdateProfileRequest, UserProfile } from '@nodewatch/shared';
import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/form/form-field';
import { Face } from '@/components/shared/face';
import { RoomyButton } from '@/components/shared/roomy-button';
import { UnsavedChanges } from '@/components/shared/unsaved-changes';
import { getFieldErrors } from '@/lib/describe-error';
import { useFailure } from '@/lib/use-failure';
import { fullName } from '@/lib/workspaces/describe-workspace';
import { checkNames } from './account-rules';
import { useUpdateName } from './use-account-actions';

const NAMES = ['firstName', 'lastName'] as const;
const LABELS = { firstName: 'First name', lastName: 'Last name' };

/** The own name, and a form in its place while somebody changes it. */
export function OwnName({ user }: { user: UserProfile }) {
  const [isEditing, setEditing] = useState(false);
  const edit = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // The form is gone, so the focus goes back to where it was opened.
  useEffect(() => {
    if (wasEditing.current && !isEditing) edit.current?.focus({ preventScroll: true });
    wasEditing.current = isEditing;
  }, [isEditing]);
  if (isEditing) return <NameForm user={user} onClose={() => setEditing(false)} />;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <span className="flex min-w-0 items-center gap-3">
        <Face person={user} className="size-8" />
        <span className="min-w-0">{fullName(user)}</span>
      </span>
      <RoomyButton
        ref={edit}
        variant="outline"
        size="sm"
        aria-label="Edit your name"
        onClick={() => setEditing(true)}
      >
        Edit
      </RoomyButton>
    </div>
  );
}

const trimmed = ({ firstName, lastName }: UpdateProfileRequest): UpdateProfileRequest => ({
  firstName: firstName.trim(),
  lastName: lastName.trim(),
});
const isSame = (a: UpdateProfileRequest, b: UpdateProfileRequest) =>
  a.firstName === b.firstName && a.lastName === b.lastName;

function NameForm({ user, onClose }: { user: UserProfile; onClose: () => void }) {
  const update = useUpdateName();
  const failure = useFailure(update.error);
  const form = useRef<HTMLFormElement>(null);
  const [from] = useState(user);
  const [draft, setDraft] = useState<UpdateProfileRequest>(from);
  const [problems, setProblems] = useState<ReturnType<typeof checkNames>>({});
  const name = trimmed(draft);
  const isChanged = !isSame(name, user);
  const wasRenamed = !isSame(user, from) && isChanged;
  const isBlocked = !isChanged || failure.seconds > 0;
  const focus = (field: string) =>
    form.current?.querySelector<HTMLInputElement>(`[name=${field}]`)?.focus();

  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, []);

  const submit: ComponentProps<'form'>['onSubmit'] = (event) => {
    event.preventDefault();
    if (isBlocked || update.isPending) return;
    const next = checkNames(name);
    setProblems(next);
    const first = NAMES.find((field) => next[field]);
    if (first) {
      focus(first);
      return;
    }
    update.mutate(name, {
      onSuccess: (saved) => {
        toast.success(`Your name is now ${fullName(saved)}`);
        onClose();
      },
    });
  };

  const rejected = update.isPending ? {} : getFieldErrors(update.error);
  return (
    <>
      <form
        ref={form}
        noValidate
        method="post"
        aria-label="Change your name"
        className="max-w-md"
        onSubmit={submit}
        onKeyDown={(event) => {
          // Escape also ends the input of some scripts, which is not meant for the form.
          const isMeant = event.key === 'Escape' && !event.nativeEvent.isComposing;
          if (isMeant && !update.isPending) onClose();
        }}
      >
        {NAMES.map((field, index) => (
          <FormField
            key={field}
            name={field}
            label={LABELS[field]}
            autoComplete={field === 'firstName' ? 'given-name' : 'family-name'}
            enterKeyHint={index === 0 ? 'next' : 'done'}
            required
            value={draft[field]}
            readOnly={update.isPending}
            onChange={({ target }) => {
              const text = target.value;
              setDraft((before) => ({ ...before, [field]: text }));
              // Disappears with the correction, and comes back only with the next attempt.
              const next = checkNames({ ...name, [field]: text.trim() })[field];
              setProblems(({ [field]: old, ...others }) =>
                old !== undefined && old === next ? { ...others, [field]: old } : others,
              );
              if (failure.seconds === 0) update.reset();
            }}
            error={problems[field] ?? (rejected[field] && 'Check this name.')}
            isLast={index === 1}
            formError={index === 1 && !update.isPending ? failure.text : undefined}
            hint={
              index === 0
                ? undefined
                : wasRenamed
                  ? `Your name was changed to ${fullName(user)} meanwhile. Saving replaces that name.`
                  : 'Everybody in your workspaces sees your name.'
            }
          />
        ))}
        <div className="mt-1 flex flex-wrap gap-2">
          <RoomyButton
            type="submit"
            isLoading={update.isPending}
            aria-disabled={isBlocked || undefined}
          >
            {update.isPending ? 'Saving…' : 'Save changes'}
          </RoomyButton>
          <RoomyButton
            variant="outline"
            aria-disabled={update.isPending || undefined}
            onClick={() => !update.isPending && onClose()}
          >
            Cancel
          </RoomyButton>
        </div>
      </form>
      <UnsavedChanges
        isUnsaved={isChanged && !update.isPending}
        title="Leave without saving your name?"
      >
        <p>Your change is not saved yet.</p>
      </UnsavedChanges>
    </>
  );
}
