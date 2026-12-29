import type { MemberResponse } from '@nodewatch/shared';
import { RoomyButton } from '@/components/shared/roomy-button';
import { Search } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FormMessage } from '@/components/form/form-message';
import { Face } from '@/components/shared/face';
import { RowsPlaceholder } from '@/components/shared/list-states';
import { DialogActions, SeriousDialog, SeriousForm } from '@/components/shared/serious-dialog';
import { SettingsRow } from '@/components/shared/settings-layout';
import { ShowMore } from '@/components/shared/show-more';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ApiError } from '@/lib/api/api-error';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { fullName, ROLE_NAMES } from '@/lib/workspaces/describe-workspace';
import { useUserId } from '@/lib/workspaces/workspace-cache';
import { SEARCH_MAX_LENGTH, useMemberSearch } from './use-member-search';
import { useMembers, useTransferOwnership } from './use-members';

/** The person cannot become the owner, so somebody else has to be chosen. */
const isRefused = (error: unknown) =>
  error instanceof ApiError &&
  ['MEMBER_NOT_FOUND', 'MEMBER_NOT_VERIFIED'].includes(error.code ?? '');

/** Only for the owner. Others see nothing, except when they were the owner a moment ago. */
export function TransferOwnership() {
  const { workspace, may } = useCurrentWorkspace();
  // Each opening is a new dialog, without the choice and the entries of the last one.
  const [dialog, setDialog] = useState({ key: 0, isOpen: false });
  const close = () => setDialog((before) => ({ ...before, isOpen: false }));
  const transfer = useTransferOwnership((member, { name, role }) => {
    close();
    toast.success(`${fullName(member)} owns ${name} now`, {
      description: `Your role is ${ROLE_NAMES[role]}.`,
    });
  });
  const [chosen, setChosen] = useState<MemberResponse>();
  const [isConfirming, setConfirming] = useState(false);
  const isAllowed = may('ownership:transfer');

  // While nobody knows what the last attempt did, the dialog continues there.
  const isAtConfirmation =
    chosen !== undefined && (isConfirming || transfer.isUnknown) && !isRefused(transfer.error);
  return (
    <>
      {isAllowed && (
        <SettingsRow
          title="Transfer the ownership"
          text="Another member becomes the owner, and you become an admin."
          action={
            <RoomyButton
              variant="outline"
              onClick={() => {
                transfer.reset();
                if (!transfer.isUnknown) {
                  setChosen(undefined);
                  setConfirming(false);
                }
                setDialog(({ key }) => ({ key: key + 1, isOpen: true }));
              }}
            >
              Transfer ownership
            </RoomyButton>
          }
        />
      )}
      <SeriousDialog
        key={dialog.key}
        isOpen={dialog.isOpen}
        onClose={close}
        isPending={transfer.isPending}
        title={isAtConfirmation ? 'Confirm the new owner' : 'Transfer the ownership'}
        description={
          isAtConfirmation ? (
            <p>Read what changes, and confirm it with your password.</p>
          ) : (
            <p>
              Choose the member who will own {workspace.name}. Only somebody with a verified email
              address can.
            </p>
          )
        }
      >
        {isAtConfirmation ? (
          <Confirmation
            member={chosen}
            transfer={transfer}
            isOpen={dialog.isOpen}
            isAllowed={isAllowed}
            onBack={() => {
              transfer.reset();
              setConfirming(false);
            }}
            onClose={close}
          />
        ) : (
          <Candidates
            chosen={chosen}
            onChoose={(member) => {
              transfer.reset();
              setChosen(member);
              // After a refusal, the new choice is confirmed in its own step again.
              setConfirming(false);
            }}
            problem={
              isRefused(transfer.error)
                ? describeError(transfer.error)
                : isAllowed
                  ? undefined
                  : 'Only the owner can transfer the ownership.'
            }
            onContinue={() => setConfirming(true)}
            onClose={close}
          />
        )}
      </SeriousDialog>
    </>
  );
}

const Row = ({ member, children }: { member: MemberResponse; children?: ReactNode }) => (
  <>
    <Face person={member} className="size-8" />
    <span className="type-small min-w-0 flex-1 basis-32 wrap-anywhere">
      <span className="block font-medium">{fullName(member)}</span>
      <span className="block text-muted-foreground">
        {member.email !== null && `${member.email} · `}
        {ROLE_NAMES[member.role]}
      </span>
    </span>
    {children}
  </>
);

interface CandidatesProps {
  chosen: MemberResponse | undefined;
  onChoose: (member: MemberResponse) => void;
  /** Why the choice does not work. */
  problem: string | undefined;
  onContinue: () => void;
  onClose: () => void;
}

function Candidates({ chosen, onChoose, problem, onContinue, onClose }: CandidatesProps) {
  const id = useId();
  const userId = useUserId();
  const { text, setText, isTooLong, search } = useMemberSearch();
  const list = useMembers({ search });
  const candidates = list.members?.filter((member) => member.userId !== userId);
  const isReady = chosen !== undefined && problem === undefined;
  return (
    <>
      <div>
        <div className="relative">
          <Search
            aria-hidden="true"
            className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search by name or email address"
            placeholder="Search by name or email address"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={({ target }) => setText(target.value)}
            className="bg-card pl-9 pointer-coarse:h-11"
          />
        </div>
        {/* Always the same height. Otherwise "Continue" moves away while somebody presses it. */}
        <div className="mt-3 h-[min(18rem,40dvh)] overflow-y-auto overscroll-contain rounded-lg border bg-card">
          {!candidates ? (
            list.error ? (
              <ErrorState
                title="The members could not be loaded"
                onRetry={() => void list.refetch()}
                isRetrying={list.isFetching}
              >
                {describeError(list.error)}
              </ErrorState>
            ) : (
              <RowsPlaceholder label="Loading the members…" />
            )
          ) : (
            <>
              {candidates.length === 0 && !list.hasNextPage && (
                <EmptyState title={search ? 'Nobody found' : 'You are the only member'}>
                  {search
                    ? 'Try another part of the name or address.'
                    : 'Invite somebody first. The ownership can only go to a member.'}
                </EmptyState>
              )}
              <RadioGroup
                aria-label="New owner"
                value={chosen?.userId ?? ''}
                onValueChange={(next) => {
                  const member = candidates.find((one) => one.userId === next);
                  if (member) onChoose(member);
                }}
                className="grid-cols-[minmax(0,1fr)] gap-0 divide-y"
              >
                {candidates.map((member) => (
                  <label
                    key={member.userId}
                    htmlFor={`${id}-${member.userId}`}
                    className="flex min-h-11 cursor-pointer items-center gap-3 px-3.5 py-2 transition-colors hover:bg-accent has-data-[state=checked]:bg-accent"
                  >
                    <RadioGroupItem id={`${id}-${member.userId}`} value={member.userId} />
                    <Row member={member} />
                  </label>
                ))}
              </RadioGroup>
              {list.hasNextPage && (
                <ShowMore
                  what="members"
                  onClick={() => void list.fetchNextPage()}
                  isLoading={list.isFetchingNextPage}
                  problem={list.isFetchNextPageError ? describeError(list.error) : undefined}
                />
              )}
            </>
          )}
        </div>
        <p role="status" className="sr-only">
          {search && candidates && !list.isFetching
            ? `${candidates.length}${list.hasNextPage ? ' or more' : ''} found`
            : ''}
        </p>
        <div className="grid min-h-8">
          <FormMessage
            role="alert"
            isError
            text={
              problem ??
              (isTooLong ? `Search for up to ${SEARCH_MAX_LENGTH} characters.` : undefined)
            }
          />
        </div>
      </div>
      <DialogActions>
        <RoomyButton variant="outline" onClick={onClose}>
          Cancel
        </RoomyButton>
        <RoomyButton
          aria-disabled={!isReady || undefined}
          onClick={(event) => {
            // The button of the next step stands in the same place.
            if (isReady && event.detail < 2) onContinue();
          }}
        >
          Continue
        </RoomyButton>
      </DialogActions>
    </>
  );
}

interface ConfirmationProps {
  member: MemberResponse;
  transfer: ReturnType<typeof useTransferOwnership>;
  isOpen: boolean;
  isAllowed: boolean;
  onBack: () => void;
  onClose: () => void;
}

function Confirmation({ member, transfer, isOpen, isAllowed, onBack, onClose }: ConfirmationProps) {
  const { workspace } = useCurrentWorkspace();
  const { data: user } = useCurrentUser({ sharesRecent: true });
  const top = useRef<HTMLDivElement>(null);
  // The button that led here is gone. The dialog reads its new title.
  useEffect(() => {
    top.current?.closest<HTMLElement>('[role=alertdialog]')?.focus();
  }, []);
  const name = fullName(member);
  return (
    <>
      <div
        ref={top}
        className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3.5 py-2.5"
      >
        <Row member={member}>
          {!transfer.isPending && !transfer.isUnknown && (
            <RoomyButton
              variant="outline"
              size="sm"
              aria-label="Change the new owner"
              onClick={onBack}
            >
              Change
            </RoomyButton>
          )}
        </Row>
      </div>
      <ul className="type-small list-disc space-y-1.5 pl-5 wrap-anywhere text-muted-foreground">
        <li>{name} becomes the owner, with every right in this workspace.</li>
        <li>
          You become an admin. You can no longer transfer or delete the workspace, or manage admins.
        </li>
        <li>Open invitations for new admins that you have sent are revoked.</li>
        <li>You cannot take this back. Only {name} can return the ownership.</li>
      </ul>
      <SeriousForm
        action="Transfer ownership"
        pendingAction="Transferring…"
        isDestructive
        workspaceName={workspace.name}
        email={user?.email}
        state={transfer}
        isOpen={isOpen}
        obstacle={isAllowed ? undefined : 'Only the owner can transfer the ownership.'}
        onConfirm={(entries) => transfer.run(member, entries)}
        onCancel={onClose}
      />
    </>
  );
}
