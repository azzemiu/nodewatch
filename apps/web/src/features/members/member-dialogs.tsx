import type { InvitableRole, MemberResponse } from '@nodewatch/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { FormMessage } from '@/components/form/form-message';
import { Choice } from '@/components/shared/choice';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useFailure } from '@/lib/use-failure';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import {
  dangerZonePath,
  ASSIGNABLE_ROLES,
  fullName,
  ROLE_NAMES,
} from '@/lib/workspaces/describe-workspace';
import { describeWork } from './describe-work';
import { isMemberMissing, useChangeRole, useLeaveWorkspace, useRemoveMember } from './use-members';

interface DialogProps {
  isOpen: boolean;
  onClose: () => void;
}
interface MemberDialogProps extends DialogProps {
  member: MemberResponse;
  /** The change was confirmed, or the member turned out to be gone. */
  onDone?: () => void;
}

/** What the user should know before the change, for roles that take something away. */
function explain(from: MemberResponse['role'], to: InvitableRole): string {
  if (from === to) return '';
  if (to === 'VIEWER') {
    return 'Their unfinished tasks and all of their assets will have nobody responsible. Changing the role back does not return them.';
  }
  if (from === 'ADMIN') {
    return 'They can no longer manage members, and open invitations that they have sent are revoked.';
  }
  return '';
}

export function RoleDialog({ member, isOpen, onClose }: MemberDialogProps) {
  const { mayManage } = useCurrentWorkspace();
  const change = useChangeRole();
  const failure = useFailure(change.error);
  const focus = useReturnFocus();
  const [role, setRole] = useState(member.role);
  const name = fullName(member);
  const roles = ASSIGNABLE_ROLES.filter(({ id }) => mayManage(id));
  const chosen = roles.find(({ id }) => id === role)?.id;
  // The role of the user can change while the dialog is open.
  const isAllowed = mayManage(member.role) && chosen !== undefined;
  const isReady = isAllowed && chosen !== member.role && failure.seconds === 0;

  const submit = () => {
    // It can still be pressed while it closes.
    if (!isOpen || !isReady || change.isPending) return;
    change.mutate(
      { memberId: member.userId, role: chosen },
      {
        onSuccess: ({ work }) => {
          toast.success(`${name} is ${ROLE_NAMES[chosen]} now`, {
            description: describeWork(work),
          });
          onClose();
        },
      },
    );
  };
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next && !change.isPending) onClose();
      }}
    >
      <DialogContent {...focus} showCloseButton={false} aria-busy={change.isPending}>
        <DialogHeader className="pr-0">
          <DialogTitle className="wrap-anywhere">Change the role of {name}</DialogTitle>
          <DialogDescription>The new role applies at once.</DialogDescription>
        </DialogHeader>
        <Choice
          label="Role"
          options={roles}
          value={role as InvitableRole}
          onChange={(next) => {
            setRole(next);
            change.reset();
          }}
          isReadOnly={change.isPending}
        />
        {/* Has its place already, so that the buttons stay where they are. */}
        <div className="-my-1 grid min-h-16">
          <FormMessage
            role="status"
            text={
              change.isPending || failure.text !== undefined || !chosen
                ? undefined
                : explain(member.role, chosen) || undefined
            }
          />
          <FormMessage
            role="alert"
            isError
            text={
              change.isPending
                ? undefined
                : (failure.text ??
                  (isAllowed ? undefined : 'Your role does not allow this change any more.'))
            }
          />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="pointer-coarse:h-11"
            aria-disabled={change.isPending || undefined}
            onClick={() => !change.isPending && onClose()}
          >
            Cancel
          </Button>
          <Button
            className="pointer-coarse:h-11"
            isLoading={change.isPending}
            aria-disabled={!isReady || undefined}
            onClick={submit}
          >
            {change.isPending ? 'Changing…' : 'Change role'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveDialog({ member, isOpen, onClose, onDone }: MemberDialogProps) {
  const { workspace, mayManage } = useCurrentWorkspace();
  const remove = useRemoveMember();
  const failure = useFailure(remove.error);
  const name = fullName(member);
  const isAllowed = mayManage(member.role);
  const finish = () => {
    onClose();
    onDone?.();
  };
  return (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={onClose}
      title={`Remove ${name} from ${workspace.name}?`}
      action="Remove member"
      pendingAction="Removing…"
      isPending={remove.isPending}
      isBlocked={!isAllowed || failure.seconds > 0}
      problem={failure.text ?? (isAllowed ? undefined : 'Your role does not allow this any more.')}
      onConfirm={() =>
        remove.mutate(member.userId, {
          onSuccess: (work) => {
            toast.success(`${name} was removed`, { description: describeWork(work) });
            finish();
          },
          onError: (error) => {
            if (!isMemberMissing(error)) return;
            toast.info(`${name} was not a member any more`);
            finish();
          },
        })
      }
    >
      <p>
        They lose access at once. All of their tasks and assets in this workspace will have nobody
        responsible, and their open invitations may be revoked.
      </p>
      <p>Their Nodewatch account and their other workspaces stay as they are.</p>
    </ConfirmDialog>
  );
}

/** `onLeft` opens another page. The owner only learns why leaving is not possible. */
export function LeaveDialog({
  isOpen,
  onClose,
  onLeft,
}: DialogProps & { onLeft: () => Promise<void> | void }) {
  const { workspace } = useCurrentWorkspace();
  const leave = useLeaveWorkspace(async () => {
    onClose();
    await onLeft();
    toast.success(`You left ${workspace.name}`);
  });
  const failure = useFailure(leave.error);
  if (workspace.role === 'OWNER') {
    return (
      <ConfirmDialog
        isOpen={isOpen}
        onClose={onClose}
        title={`You own ${workspace.name}`}
        cancel="Close"
      >
        <p>
          A workspace always has exactly one owner, so you cannot leave it before you hand the
          ownership to another member.
        </p>
        <p>
          <Link
            to={dangerZonePath(workspace.id)}
            className="inline-flex items-center text-foreground underline underline-offset-4 pointer-coarse:min-h-11"
          >
            Transfer the ownership
          </Link>
        </p>
      </ConfirmDialog>
    );
  }
  return (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={onClose}
      title={`Leave ${workspace.name}?`}
      action="Leave workspace"
      pendingAction="Leaving…"
      isPending={leave.isPending}
      isBlocked={failure.seconds > 0}
      problem={failure.text}
      onConfirm={() => leave.mutate()}
    >
      <p>
        You lose access at once. All of your tasks and assets in this workspace will have nobody
        responsible.
      </p>
      <p>To come back, you need a new invitation. Your account stays as it is.</p>
    </ConfirmDialog>
  );
}
