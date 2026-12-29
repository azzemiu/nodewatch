import type { WorkspaceResponse } from '@nodewatch/shared';
import { type ComponentProps, type ReactNode, useRef, useState } from 'react';
import { FormField } from '@/components/form/form-field';
import { SubmitButton } from '@/components/form/submit-button';
import { getFieldErrors } from '@/lib/describe-error';
import { UnknownOutcomeError } from '@/lib/outcome';
import { useFailure } from '@/lib/use-failure';
import { useCreateWorkspace } from '@/lib/workspaces/use-workspaces';
import { checkWorkspaceName, normalizeWorkspaceName } from '@/lib/workspaces/workspace-rules';

const describeUnknown = ({ wasChecked }: UnknownOutcomeError) =>
  wasChecked
    ? 'The answer of the server got lost, and the workspace is not in your list. You can try again.'
    : 'The answer of the server got lost. Look at your workspaces before you try again, because it may exist.';

interface CreateWorkspaceFormProps {
  /** Runs only while the form is still visible. */
  onCreated: (workspace: WorkspaceResponse) => void;
  /** Another way out, next to the button. */
  cancel?: ReactNode;
}

export function CreateWorkspaceForm({ onCreated, cancel }: CreateWorkspaceFormProps) {
  const create = useCreateWorkspace();
  const failure = useFailure(create.error);
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  // Two clicks can arrive before the button knows about the first one.
  const isSent = useRef(false);

  const read = () => normalizeWorkspaceName(input.current?.value ?? '');
  const submit: ComponentProps<'form'>['onSubmit'] = (event) => {
    event.preventDefault();
    if (isSent.current || failure.seconds > 0) return;
    const name = read();
    const next = checkWorkspaceName(name);
    setProblem(next);
    if (next) {
      input.current?.focus();
      return;
    }
    isSent.current = true;
    create.mutate(name, {
      onSuccess: onCreated,
      onError: () => {
        isSent.current = false;
        input.current?.focus();
      },
    });
  };

  const isRejected = !create.isPending && getFieldErrors(create.error)['name'] !== undefined;
  const formError =
    create.error instanceof UnknownOutcomeError ? describeUnknown(create.error) : failure.text;
  return (
    <form noValidate method="post" aria-label="Create a workspace" onSubmit={submit}>
      <FormField
        ref={input}
        name="workspace-name"
        label="Workspace name"
        autoComplete="off"
        enterKeyHint="done"
        required
        readOnly={create.isPending || create.isSuccess}
        // Disappears with the correction, and comes back only with the next attempt.
        onChange={() =>
          setProblem((before) => (checkWorkspaceName(read()) === before ? before : undefined))
        }
        error={problem ?? (isRejected ? 'Choose another name.' : undefined)}
        formError={create.isPending ? undefined : formError}
        hint="For example the name of your team or company. You can use up to 60 characters."
        isLast
      />
      <div className="flex flex-col gap-3 sm:flex-row-reverse sm:items-center">
        <div className="min-w-0 sm:flex-1">
          <SubmitButton
            state={
              create.isSuccess
                ? 'done'
                : create.isPending
                  ? 'pending'
                  : failure.seconds > 0
                    ? 'blocked'
                    : 'ready'
            }
            labels={['Create workspace', 'Creating…', 'Created']}
            wait={{ label: 'Try again', seconds: failure.seconds }}
          />
        </div>
        {cancel}
      </div>
      <p role="status" className="sr-only">
        {create.isPending ? 'Creating the workspace.' : ''}
      </p>
    </form>
  );
}
