import { useState } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api/api-error';
import { describeError } from '@/lib/describe-error';
import { useFailure } from '@/lib/use-failure';
import type { useAnswerInvitation } from './use-received-invitations';

type Answering = Pick<ReturnType<typeof useAnswerInvitation>, 'isPending' | 'error'>;

/** The shared texts speak to people who manage the workspace. */
const FOR_INVITED: Record<string, string> = {
  MEMBER_LIMIT_REACHED:
    'This workspace is full at the moment. Your invitation stays valid, so ask the person who invited you and try again later.',
  ALREADY_MEMBER: 'You are already a member of this workspace.',
  INVITATION_REVOKED: 'This invitation was revoked. Ask the person who invited you.',
  INVITATION_EXPIRED: 'This invitation has expired. Ask the person who invited you for a new one.',
  INVITATION_ACCEPTED: 'This invitation was already accepted.',
  INVITATION_DECLINED: 'You have already declined this invitation.',
  INVALID_TOKEN: 'This link does not work any more. A newer email may have replaced it.',
  INVITATION_NOT_FOUND: 'This invitation is not available any more.',
};

/** The reason in the words of the invited person. */
export function describeAnswerError(error: unknown): string | undefined {
  if (error instanceof ApiError) {
    const known = FOR_INVITED[error.code ?? ''];
    if (known) return known;
    if (error.kind !== 'http' || (error.status ?? 0) >= 500) {
      return 'It is not known whether your answer arrived. You can safely try again.';
    }
  }
  return describeError(error);
}

interface AnswerButtonsProps extends Answering {
  workspaceName: string;
  onAccept: () => void;
  onDecline: () => void;
  /** For the main action of a page. */
  isLarge?: boolean;
  /** Accepting needs something else first. Declining does not. */
  canAccept?: boolean;
}

/** Nothing happens without a click here, and declining asks once more. */
export function AnswerButtons({
  workspaceName,
  onAccept,
  onDecline,
  isPending,
  error,
  isLarge = false,
  canAccept = true,
}: AnswerButtonsProps) {
  const [kind, setKind] = useState<'accept' | 'decline'>();
  const { seconds } = useFailure(error);
  const isBlocked = isPending || seconds > 0;
  const size = isLarge ? 'h-11 w-full text-base' : 'pointer-coarse:h-11';
  const text = isPending ? undefined : describeAnswerError(error);
  const answer = (next: 'accept' | 'decline') => {
    if (isBlocked) return;
    setKind(next);
    if (next === 'accept') onAccept();
    else onDecline();
  };
  const [isDeclining, setDeclining] = useState(false);
  return (
    <div className={isLarge ? 'flex flex-col gap-2' : 'flex flex-wrap items-center gap-2'}>
      {canAccept && (
        <Button
          size={isLarge ? 'lg' : 'sm'}
          className={size}
          aria-label={isLarge ? undefined : `Accept the invitation to ${workspaceName}`}
          isLoading={isPending && kind === 'accept'}
          aria-disabled={isBlocked || undefined}
          onClick={() => answer('accept')}
        >
          {isPending && kind === 'accept' ? 'Accepting…' : 'Accept'}
        </Button>
      )}
      <Button
        variant="outline"
        size={isLarge ? 'lg' : 'sm'}
        className={size}
        aria-label={isLarge ? undefined : `Decline the invitation to ${workspaceName}`}
        isLoading={isPending && kind === 'decline'}
        aria-disabled={isBlocked || undefined}
        onClick={() => !isBlocked && setDeclining(true)}
      >
        {isPending && kind === 'decline' ? 'Declining…' : 'Decline'}
      </Button>
      <p role="alert" className="type-small w-full text-destructive empty:hidden">
        {text}
      </p>
      <ConfirmDialog
        isOpen={isDeclining}
        onClose={() => setDeclining(false)}
        title={`Decline the invitation to ${workspaceName}?`}
        action="Decline invitation"
        onConfirm={() => {
          setDeclining(false);
          answer('decline');
        }}
      >
        <p>To join later, you need a new invitation.</p>
      </ConfirmDialog>
    </div>
  );
}
