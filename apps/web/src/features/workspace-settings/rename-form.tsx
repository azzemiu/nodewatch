import { RoomyButton } from '@/components/shared/roomy-button';
import { type ComponentProps, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/form/form-field';
import { Fact, Facts } from '@/components/shared/facts';
import { UnsavedChanges } from '@/components/shared/unsaved-changes';
import { getFieldErrors } from '@/lib/describe-error';
import { useFailure } from '@/lib/use-failure';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { checkWorkspaceName, normalizeWorkspaceName } from '@/lib/workspaces/workspace-rules';
import { useRenameWorkspace } from './use-workspace-settings';

/** The name, as a field for those who may change it and as a text for everybody else. */
export function RenameForm() {
  const { workspace, may } = useCurrentWorkspace();
  const rename = useRenameWorkspace();
  const failure = useFailure(rename.error);
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  /** Undefined while the field shows the current name, which can then change by itself. */
  const [draft, setDraft] = useState<{ text: string; from: string }>();
  const isAllowed = may('workspace:manage');
  const name = normalizeWorkspaceName(draft?.text ?? workspace.name);
  const isChanged = draft !== undefined && name !== workspace.name;
  const isUnsaved = isAllowed && isChanged && !rename.isPending;

  const discard = () => {
    setDraft(undefined);
    setProblem(undefined);
    rename.reset();
  };

  const submit: ComponentProps<'form'>['onSubmit'] = (event) => {
    event.preventDefault();
    if (!isChanged || rename.isPending || failure.seconds > 0) return;
    const next = checkWorkspaceName(name);
    setProblem(next);
    if (next) {
      input.current?.focus();
      return;
    }
    rename.mutate(name, {
      onSuccess: (saved) => {
        setDraft(undefined);
        toast.success(`The workspace is now called ${saved.name}`);
      },
    });
  };

  if (!isAllowed) {
    return (
      <>
        <Facts>
          <Fact label="Name">{workspace.name}</Fact>
        </Facts>
        <p role="status" className="type-small mt-3 text-muted-foreground">
          {isChanged
            ? 'Your role changed, so you cannot rename the workspace any more. Your change was not saved.'
            : 'The owner and admins can change the name.'}
        </p>
      </>
    );
  }

  const isRejected = !rename.isPending && getFieldErrors(rename.error)['name'] !== undefined;
  const wasRenamed = isChanged && draft.from !== workspace.name;
  return (
    <>
      <form noValidate method="post" aria-label="Rename the workspace" onSubmit={submit}>
        <div className="max-w-md">
          <FormField
            ref={input}
            name="name"
            label="Name"
            autoComplete="off"
            enterKeyHint="done"
            required
            value={draft?.text ?? workspace.name}
            readOnly={rename.isPending}
            onChange={({ target }) => {
              const text = target.value;
              setDraft((before) => ({ text, from: before?.from ?? workspace.name }));
              // Disappears with the correction, and comes back only with the next attempt.
              const next = checkWorkspaceName(normalizeWorkspaceName(text));
              setProblem((before) => (next === before ? before : undefined));
              if (failure.seconds === 0) rename.reset();
            }}
            error={problem ?? (isRejected ? 'Choose another name.' : undefined)}
            formError={rename.isPending ? undefined : failure.text}
            hint={
              wasRenamed
                ? `Somebody has renamed the workspace to ${workspace.name} meanwhile. Saving replaces that name.`
                : 'Everybody in the workspace sees it. Up to 60 characters.'
            }
            isLast
          />
        </div>
        <div className="mt-1 flex flex-wrap gap-2">
          <RoomyButton
            type="submit"
            isLoading={rename.isPending}
            aria-disabled={!isChanged || failure.seconds > 0 || undefined}
          >
            {rename.isPending ? 'Saving…' : 'Save name'}
          </RoomyButton>
          {isUnsaved && (
            <RoomyButton
              variant="outline"
              onClick={() => {
                discard();
                input.current?.focus();
              }}
            >
              Cancel
            </RoomyButton>
          )}
        </div>
      </form>
      <UnsavedChanges isUnsaved={isUnsaved} title="Leave without saving the name?">
        <p>{name ? `The new name “${name}” is not saved yet.` : 'Your change is not saved yet.'}</p>
      </UnsavedChanges>
    </>
  );
}
