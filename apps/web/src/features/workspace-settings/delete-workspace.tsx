import type { DeletedWorkspaceResponse } from '@nodewatch/shared';
import { RoomyButton } from '@/components/shared/roomy-button';
import { RECOVERY_PERIOD_DAYS } from '@nodewatch/domain';
import { useState } from 'react';
import { SeriousDialog, SeriousForm } from '@/components/shared/serious-dialog';
import { SettingsRow } from '@/components/shared/settings-layout';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { useDeleteWorkspace } from './use-workspace-settings';

interface DeleteWorkspaceProps {
  /** Opens another page. */
  onDeleted: (deleted: DeletedWorkspaceResponse) => Promise<void> | void;
}

/** Only for the owner. Others see nothing, except when they were the owner a moment ago. */
export function DeleteWorkspace({ onDeleted }: DeleteWorkspaceProps) {
  const { workspace, may } = useCurrentWorkspace();
  const { data: user } = useCurrentUser({ sharesRecent: true });
  // Each opening is a new dialog, without the entries of the last one.
  const [dialog, setDialog] = useState({ key: 0, isOpen: false });
  const close = () => setDialog((before) => ({ ...before, isOpen: false }));
  const remove = useDeleteWorkspace(async (deleted) => {
    close();
    await onDeleted(deleted);
  });
  const isAllowed = may('workspace:delete');
  return (
    <>
      {isAllowed && (
        <SettingsRow
          title="Delete the workspace"
          text={`Everybody loses access at once. You can restore it for ${RECOVERY_PERIOD_DAYS} days.`}
          action={
            <RoomyButton
              variant="destructive"
              onClick={() => {
                remove.reset();
                setDialog(({ key }) => ({ key: key + 1, isOpen: true }));
              }}
            >
              Delete workspace
            </RoomyButton>
          }
        />
      )}
      <SeriousDialog
        key={dialog.key}
        isOpen={dialog.isOpen}
        onClose={close}
        isPending={remove.isPending}
        title={`Delete ${workspace.name}?`}
        description={
          <ul className="list-disc space-y-1.5 pl-5">
            <li>You and all members lose access at once.</li>
            <li>Open invitations are revoked, and stay revoked if you restore the workspace.</li>
            <li>
              Nothing is erased. Only you can restore the workspace, for {RECOVERY_PERIOD_DAYS}{' '}
              days, with its members and their roles.
            </li>
          </ul>
        }
      >
        <SeriousForm
          action="Delete workspace"
          pendingAction="Deleting…"
          isDestructive
          workspaceName={workspace.name}
          email={user?.email}
          state={remove}
          isOpen={dialog.isOpen}
          obstacle={isAllowed ? undefined : 'Only the owner can delete the workspace.'}
          onConfirm={(entries) => remove.run(workspace.id, entries)}
          onCancel={close}
        />
      </SeriousDialog>
    </>
  );
}
