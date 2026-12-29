import type { DeletedWorkspaceResponse } from '@nodewatch/shared';
import { RoomyButton } from '@/components/shared/roomy-button';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Panel } from '@/components/shared/app-page';
import { SettingsRow, SettingsSection } from '@/components/shared/settings-layout';
import { LeaveDialog } from '@/features/members/member-dialogs';
import { OwnerName } from '@/features/members/owner-name';
import { TransferOwnership } from '@/features/members/transfer-ownership';
import { DeleteWorkspace } from '@/features/workspace-settings/delete-workspace';
import { DELETED_WORKSPACES_PATH } from '@/lib/account-paths';
import { formatMoment } from '@/lib/format-day';
import { usePageTitle } from '@/lib/use-page-title';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';

export function DangerZonePage() {
  usePageTitle('Danger zone');
  const navigate = useNavigate();
  const { workspace } = useCurrentWorkspace();
  const isOwner = workspace.role === 'OWNER';

  // Leads to another workspace, or to the start page when there is none.
  const openNext = async () => navigate('/app', { replace: true });
  const showDeleted = async ({ name, restorableUntil }: DeletedWorkspaceResponse) => {
    await openNext();
    toast.success(`${name} was deleted`, {
      description: `You can restore it until ${formatMoment(restorableUntil)}.`,
      duration: 12_000,
      action: {
        label: 'Deleted workspaces',
        onClick: () => void navigate(DELETED_WORKSPACES_PATH),
      },
    });
  };
  return (
    <SettingsSection
      title="Danger zone"
      text={
        isOwner ? (
          'These change who can use the workspace. Each one asks before anything happens.'
        ) : (
          <>
            Transferring the ownership and deleting the workspace are up to the owner, <OwnerName />
            .
          </>
        )
      }
    >
      <Panel>
        <ul className="divide-y">
          {isOwner ? (
            <SettingsRow
              title="Leave the workspace"
              text="The owner cannot leave. Transfer the ownership first, and then leave."
            />
          ) : (
            <Leave onLeft={openNext} />
          )}
          <TransferOwnership />
          <DeleteWorkspace onDeleted={showDeleted} />
        </ul>
      </Panel>
    </SettingsSection>
  );
}

function Leave({ onLeft }: { onLeft: () => Promise<void> }) {
  const [dialog, setDialog] = useState({ key: 0, isOpen: false });
  return (
    <>
      <SettingsRow
        title="Leave the workspace"
        text="You lose access at once, and need a new invitation to come back."
        action={
          <RoomyButton
            variant="outline"
            onClick={() => setDialog(({ key }) => ({ key: key + 1, isOpen: true }))}
          >
            Leave workspace
          </RoomyButton>
        }
      />
      <LeaveDialog
        key={dialog.key}
        isOpen={dialog.isOpen}
        onClose={() => setDialog((before) => ({ ...before, isOpen: false }))}
        onLeft={onLeft}
      />
    </>
  );
}
