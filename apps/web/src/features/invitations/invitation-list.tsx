import type { InvitationResponse } from '@nodewatch/shared';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { formatDay } from '@/lib/format-day';
import { useCountdown } from '@/lib/use-countdown';
import { useFailure } from '@/lib/use-failure';
import { cn } from '@/lib/utils';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { fullName, ROLE_NAMES } from '@/lib/workspaces/describe-workspace';
import { DELIVERIES, STATUS_NAMES } from './describe-invitation';
import { useResendInvitation, useRevokeInvitation } from './use-invitations';

/** The invitations of a workspace. Whether one is open and what its email does are two things. */
export function InvitationList({ invitations }: { invitations: InvitationResponse[] }) {
  return (
    <ul aria-label="Invitations" className="@container divide-y">
      {invitations.map((invitation) => (
        <Invitation key={invitation.id} invitation={invitation} />
      ))}
    </ul>
  );
}

function Invitation({ invitation }: { invitation: InvitationResponse }) {
  const { mayManage } = useCurrentWorkspace();
  const { email, role, status, delivery, invitedBy, createdAt, lastSentAt, expiresAt } = invitation;
  const isOpen = status === 'PENDING';
  const { label, text, isProblem } = DELIVERIES[delivery];
  const invitedOn = formatDay(createdAt);
  const sentOn = formatDay(lastSentAt);
  return (
    <li className="grid items-start gap-x-6 gap-y-2 px-4 py-(--density-row) @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_12.5rem]">
      <div className="min-w-0">
        <p className="type-small font-medium wrap-anywhere">{email}</p>
        <p className="type-caption wrap-anywhere text-muted-foreground">
          {ROLE_NAMES[role]}, invited by {fullName(invitedBy)} on {invitedOn}
          {sentOn !== invitedOn && `, last email on ${sentOn}`}
        </p>
      </div>
      <div className="min-w-0">
        <p className={cn('type-small', !isOpen && 'text-muted-foreground')}>
          {STATUS_NAMES[status]}
          {isOpen && `, ends on ${formatDay(expiresAt)}`}
          {status === 'EXPIRED' && ` on ${formatDay(expiresAt)}`}
        </p>
        {/* The email of a closed invitation does not matter any more. */}
        {isOpen && (
          <div
            role="status"
            className={cn(
              'type-caption',
              isProblem ? 'text-status-warning-foreground' : 'text-muted-foreground',
            )}
          >
            <p className={cn('flex items-center gap-1.5', isProblem && 'font-medium')}>
              {isProblem && <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />}
              {label}
            </p>
            {text && <p>{text}</p>}
          </div>
        )}
      </div>
      {mayManage(role) && (isOpen || status === 'EXPIRED') && (
        <Actions invitation={invitation} isOpen={isOpen} />
      )}
    </li>
  );
}

function Actions({ invitation, isOpen }: { invitation: InvitationResponse; isOpen: boolean }) {
  const { id, email, resendAvailableAt } = invitation;
  const resend = useResendInvitation();
  const revoke = useRevokeInvitation();
  const failure = useFailure(resend.error);
  const revokeFailure = useFailure(revoke.error);
  const pause = Math.max(useCountdown(Date.parse(resendAvailableAt)), failure.seconds);
  const [isRevoking, setRevoking] = useState(false);

  const label = pause > 0 && !resend.isPending ? `Again in ${pause} s` : 'Send again';

  const send = () => {
    if (pause > 0 || resend.isPending) return;
    resend.mutate(id, {
      onSuccess: () =>
        toast.success('A new email is on its way', {
          description: `The earlier link for ${email} stopped working.`,
        }),
    });
  };
  return (
    <div className="flex flex-wrap items-start gap-2 @3xl:justify-end">
      <Button
        size="sm"
        variant="outline"
        className="pointer-coarse:h-11"
        // Starts with the visible text, for people who control the page by speaking.
        aria-label={`${label}, invitation for ${email}`}
        isLoading={resend.isPending}
        aria-disabled={pause > 0 || undefined}
        onClick={send}
      >
        <span className="tabular-nums">{label}</span>
      </Button>
      {isOpen && (
        <Button
          size="sm"
          variant="ghost"
          className="pointer-coarse:h-11"
          aria-label={`Revoke the invitation for ${email}`}
          onClick={() => setRevoking(true)}
        >
          Revoke
        </Button>
      )}
      <p role="alert" className="type-caption w-full text-destructive empty:hidden @3xl:text-right">
        {resend.isPending ? undefined : failure.text}
      </p>
      <ConfirmDialog
        isOpen={isRevoking}
        onClose={() => {
          setRevoking(false);
          revoke.reset();
        }}
        title={`Revoke the invitation for ${email}?`}
        action="Revoke invitation"
        pendingAction="Revoking…"
        isPending={revoke.isPending}
        isBlocked={revokeFailure.seconds > 0}
        problem={revokeFailure.text}
        onConfirm={() =>
          revoke.mutate(id, {
            onSuccess: () => {
              toast.success(`The invitation for ${email} was revoked`);
              setRevoking(false);
            },
          })
        }
      >
        <p>The link in the email stops working at once. You can invite this person again later.</p>
      </ConfirmDialog>
    </div>
  );
}
