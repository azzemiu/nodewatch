import type { DeletedWorkspaceResponse } from '@nodewatch/shared';
import { RoomyButton } from '@/components/shared/roomy-button';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Panel } from '@/components/shared/app-page';
import { OutdatedList, RowsPlaceholder } from '@/components/shared/list-states';
import { SeriousDialog, SeriousForm } from '@/components/shared/serious-dialog';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { describeTimeLeft, formatDay, formatMoment } from '@/lib/format-day';
import { workspacePath } from '@/lib/workspaces/describe-workspace';
import { useDeletedWorkspaces, useRestoreWorkspace } from './use-deleted-workspaces';

/** The deleted workspaces that the user can still bring back. */
export function DeletedWorkspaces() {
  const { data, error, isFetching, refetch } = useDeletedWorkspaces();
  const restore = useRestoreWorkspace();
  // Each opening is a new dialog, without the entry of the last one.
  const [dialog, setDialog] = useState<{
    key: number;
    isOpen: boolean;
    workspace?: DeletedWorkspaceResponse;
  }>({ key: 0, isOpen: false });
  const close = () => setDialog((before) => ({ ...before, isOpen: false }));
  const restored = restore.data;
  // The result closes the dialog, and the workspace has left the list.
  if (restored && dialog.isOpen) close();

  const retry = { onRetry: () => void refetch(), isRetrying: isFetching };
  return (
    <div className="flex flex-col gap-3">
      <div role="status" className="empty:hidden">
        {restored && (
          <p className="type-small flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-status-operational-border bg-status-operational-background px-4 py-3 text-status-operational-foreground">
            <span className="min-w-0 wrap-anywhere">
              {restored.name} is active again, and its members have access.
            </span>
            <RoomyButton asChild variant="outline" size="sm" className="text-foreground">
              <Link to={workspacePath(restored.id)}>Open workspace</Link>
            </RoomyButton>
          </p>
        )}
      </div>
      <Panel className="overflow-hidden">
        {!data ? (
          error ? (
            <ErrorState title="Your deleted workspaces could not be loaded" {...retry}>
              {describeError(error)}
            </ErrorState>
          ) : (
            <RowsPlaceholder label="Loading your deleted workspaces…" />
          )
        ) : data.length === 0 ? (
          <EmptyState Icon={Trash2} title="Nothing to restore">
            Workspaces that you own appear here after you delete them, for as long as you can
            restore them.
          </EmptyState>
        ) : (
          <ul className="divide-y">
            {data.map((workspace) => (
              <li
                key={workspace.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <h3 className="type-h4 wrap-anywhere">{workspace.name}</h3>
                  <p className="type-small mt-0.5 text-muted-foreground">
                    Deleted on {formatDay(workspace.deletedAt)}. You can restore it until{' '}
                    <time dateTime={workspace.restorableUntil}>
                      {formatMoment(workspace.restorableUntil)}
                    </time>{' '}
                    ({describeTimeLeft(workspace.restorableUntil)}).
                  </p>
                </div>
                <RoomyButton
                  variant="outline"
                  aria-label={`Restore ${workspace.name}`}
                  onClick={() => {
                    // An attempt with an unknown result goes on with its own workspace.
                    if (!restore.isUnknown) restore.reset();
                    setDialog((before) => ({
                      key: before.key + 1,
                      isOpen: true,
                      workspace: (restore.isUnknown && before.workspace) || workspace,
                    }));
                  }}
                >
                  Restore
                </RoomyButton>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {data && Boolean(error) && <OutdatedList {...retry}>{describeError(error)}</OutdatedList>}
      {dialog.workspace && (
        <RestoreDialog
          key={dialog.key}
          workspace={dialog.workspace}
          isOpen={dialog.isOpen}
          onClose={close}
          restore={restore}
        />
      )}
    </div>
  );
}

function RestoreDialog({
  workspace,
  isOpen,
  onClose,
  restore,
}: {
  workspace: DeletedWorkspaceResponse;
  isOpen: boolean;
  onClose: () => void;
  restore: ReturnType<typeof useRestoreWorkspace>;
}) {
  const { data: user } = useCurrentUser({ sharesRecent: true });
  return (
    <SeriousDialog
      isOpen={isOpen}
      onClose={onClose}
      isPending={restore.isPending}
      title={`Restore ${workspace.name}?`}
      description={
        <ul className="list-disc space-y-1.5 pl-5">
          <li>All members get access again at once, with the roles that they had.</li>
          <li>You are the owner, as before.</li>
          <li>Invitations that were open stay revoked. You can invite the people again.</li>
        </ul>
      }
    >
      <SeriousForm
        action="Restore workspace"
        pendingAction="Restoring…"
        email={user?.email}
        state={restore}
        isOpen={isOpen}
        onConfirm={({ currentPassword }) => restore.run(workspace, currentPassword)}
        onCancel={onClose}
      />
    </SeriousDialog>
  );
}
