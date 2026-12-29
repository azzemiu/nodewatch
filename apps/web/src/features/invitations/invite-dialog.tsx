import type { InvitableRole } from '@nodewatch/shared';
import { type ComponentProps, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/form/form-field';
import { Choice } from '@/components/shared/choice';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ApiError } from '@/lib/api/api-error';
import { checkEmail as check, INVALID_EMAIL } from '@/lib/check-email';
import { getFieldErrors } from '@/lib/describe-error';
import { useFailure } from '@/lib/use-failure';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { ASSIGNABLE_ROLES } from '@/lib/workspaces/describe-workspace';
import { useInvite } from './use-invitations';

/** Problems of the address itself, which belong to its field. */
const ABOUT_ADDRESS = ['ALREADY_MEMBER', 'INVITATION_PENDING', 'INVITATION_RECIPIENT_LIMIT'];

/** The shared texts speak to the owner of an address. */
const checkEmail = (email: string) => (email === '' ? 'Enter an email address.' : check(email));

interface InviteDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Opens the list, which shows what happens to the email. */
  onShow: () => void;
}

/** Invites one person. The address stays in its field and is read when the form is sent. */
export function InviteDialog({ isOpen, onClose, onShow }: InviteDialogProps) {
  const { workspace, mayManage } = useCurrentWorkspace();
  const invite = useInvite();
  const failure = useFailure(invite.error);
  const focus = useReturnFocus();
  const input = useRef<HTMLInputElement>(null);
  const [role, setRole] = useState<InvitableRole>('MEMBER');
  const [problem, setProblem] = useState<string>();
  // An error of the API disappears as soon as the user corrects something.
  const [isCorrected, setCorrected] = useState(false);

  const roles = ASSIGNABLE_ROLES.filter(({ id }) => mayManage(id));
  // The role of the user can change while the dialog is open.
  const isAllowed = roles.some(({ id }) => id === role);
  const read = () => input.current?.value.trim() ?? '';

  const submit: ComponentProps<'form'>['onSubmit'] = (event) => {
    event.preventDefault();
    // It can still be pressed while it closes.
    if (!isOpen || failure.seconds > 0 || !isAllowed) return;
    const email = read();
    const next = checkEmail(email);
    setProblem(next);
    if (next) {
      input.current?.focus();
      return;
    }
    setCorrected(false);
    invite.mutate(
      { email, role },
      {
        onSuccess: (invitation) => {
          toast.success(`${invitation.email} is invited`, {
            description: 'The list shows whether the email could be sent.',
            action: { label: 'Show', onClick: onShow },
          });
          onClose();
        },
        onError: () => input.current?.focus(),
      },
    );
  };

  const isShown = !invite.isPending && (!isCorrected || failure.seconds > 0);
  const text = isShown ? failure.text : undefined;
  const isAboutAddress =
    invite.error instanceof ApiError && ABOUT_ADDRESS.includes(invite.error.code ?? '');
  const isInvalid = isShown && getFieldErrors(invite.error)['email'] !== undefined;
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next && !invite.isPending) onClose();
      }}
    >
      <DialogContent {...focus} showCloseButton={false} aria-busy={invite.isPending}>
        <DialogHeader className="pr-0">
          <DialogTitle className="wrap-anywhere">Invite to {workspace.name}</DialogTitle>
          <DialogDescription>
            Only an account with this address can accept the invitation.
          </DialogDescription>
        </DialogHeader>
        <form noValidate method="post" aria-label="Invite somebody" onSubmit={submit}>
          <FormField
            ref={input}
            name="invited-email"
            label="Email address"
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            required
            readOnly={invite.isPending}
            onChange={() => {
              setCorrected(true);
              setProblem((before) => (checkEmail(read()) === before ? before : undefined));
            }}
            error={problem ?? (isInvalid ? INVALID_EMAIL : isAboutAddress ? text : undefined)}
            formError={isAllowed ? text : 'Your role does not allow you to invite people any more.'}
            isLast
          />
          <Choice
            label="Role"
            options={roles}
            value={role}
            onChange={setRole}
            isReadOnly={invite.isPending}
          />
          <DialogFooter className="mt-5">
            <Button
              variant="outline"
              className="pointer-coarse:h-11"
              aria-disabled={invite.isPending || undefined}
              onClick={() => !invite.isPending && onClose()}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="pointer-coarse:h-11"
              isLoading={invite.isPending}
              aria-disabled={failure.seconds > 0 || !isAllowed || undefined}
            >
              {invite.isPending ? 'Inviting…' : 'Send invitation'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
