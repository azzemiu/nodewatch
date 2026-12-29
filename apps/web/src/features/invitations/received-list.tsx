import type { ReceivedInvitationResponse, WorkspaceResponse } from '@nodewatch/shared';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Panel } from '@/components/shared/app-page';
import { formatDay } from '@/lib/format-day';
import { fullName, ROLE_NAMES } from '@/lib/workspaces/describe-workspace';
import { AnswerButtons } from './answer-buttons';
import { useAnswerInvitation } from './use-received-invitations';

interface ReceivedListProps {
  invitations: ReceivedInvitationResponse[];
  onAccepted: (workspace: WorkspaceResponse) => void;
}

/** What the user was invited to. Answering is possible without the link of the email. */
export function ReceivedList({ invitations, onAccepted }: ReceivedListProps) {
  return (
    <Panel>
      <ul aria-label="Invitations" className="divide-y">
        {invitations.map((invitation) => (
          <Received key={invitation.id} invitation={invitation} onAccepted={onAccepted} />
        ))}
      </ul>
    </Panel>
  );
}

function Received({
  invitation: { id, workspaceName, role, invitedBy, expiresAt, confirmationRequired },
  onAccepted,
}: Pick<ReceivedListProps, 'onAccepted'> & { invitation: ReceivedInvitationResponse }) {
  const answer = useAnswerInvitation({
    onAnswered: (result) => {
      if (result.kind === 'accepted') onAccepted(result.workspace);
      else toast.success(`You declined the invitation to ${workspaceName}`);
    },
  });
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <InvitationSummary
        workspaceName={workspaceName}
        role={ROLE_NAMES[role]}
        inviter={fullName(invitedBy)}
        expiresAt={expiresAt}
      />
      {confirmationRequired && (
        <p className="type-small text-muted-foreground">
          Admins can change a lot, so accepting needs a fresh confirmation of your email address.
        </p>
      )}
      <AnswerButtons
        workspaceName={workspaceName}
        isPending={answer.isPending}
        error={answer.error}
        canAccept={!confirmationRequired}
        onAccept={() => void answer.run('accept', id)}
        onDecline={() => void answer.run('decline', id)}
      />
    </li>
  );
}

/** The same facts with and without the link. */
export function InvitationSummary({
  workspaceName,
  role,
  inviter,
  expiresAt,
  children,
}: {
  workspaceName: string;
  role: string;
  inviter: string;
  expiresAt: string;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="type-h4 wrap-anywhere">{workspaceName}</p>
      <p className="type-small mt-0.5 wrap-anywhere text-muted-foreground">
        {inviter} invited you as <span className="font-medium text-foreground">{role}</span>. The
        invitation ends on {formatDay(expiresAt)}.
      </p>
      {children}
    </div>
  );
}
