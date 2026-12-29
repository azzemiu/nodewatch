import type { MemberResponse } from '@nodewatch/shared';
import { type ReactNode, useState } from 'react';
import { Face } from '@/components/shared/face';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { describeError } from '@/lib/describe-error';
import { formatDay } from '@/lib/format-day';
import { ASSIGNABLE_ROLES, fullName, ROLE_NAMES } from '@/lib/workspaces/describe-workspace';
import type { MemberActions, MemberRights } from './member-table';
import { isMemberMissing, useMember } from './use-members';

interface MemberDetailsProps extends Omit<MemberActions, 'onOpen'> {
  /** From the address. Undefined while nobody is chosen. */
  memberId: string | undefined;
  /** From the list, so that the details appear at once. */
  known: MemberResponse | undefined;
  rightsOf: (member: MemberResponse) => MemberRights;
  onClose: () => void;
}

/** Who somebody is, beside the list. The list keeps its search, its rows and its position. */
export function MemberDetails({ memberId, onClose, ...props }: MemberDetailsProps) {
  // The content stays while the panel leaves.
  const [last, setLast] = useState(memberId);
  if (memberId !== undefined && memberId !== last) setLast(memberId);
  return (
    <Sheet open={memberId !== undefined} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent
        className="w-full gap-0 p-0 sm:w-[24rem] sm:max-w-[calc(100vw-4rem)]"
        // There is no description for errors and while it loads.
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const row = document.querySelector<HTMLElement>(
            `[data-member="${CSS.escape(last ?? '')}"]`,
          );
          (row ?? document.querySelector<HTMLElement>('main'))?.focus({ preventScroll: true });
        }}
      >
        {last !== undefined && <Content key={last} memberId={last} onClose={onClose} {...props} />}
      </SheetContent>
    </Sheet>
  );
}

const Title = ({ children }: { children: string }) => (
  <SheetTitle className="border-b px-5 py-4 pr-14">{children}</SheetTitle>
);

function Content({
  memberId,
  known,
  rightsOf,
  onClose,
  ...actions
}: Omit<MemberDetailsProps, 'memberId'> & { memberId: string }) {
  const { data: member, error, isFetching, refetch } = useMember(memberId, known);
  if (isMemberMissing(error)) {
    return (
      <>
        <Title>Member</Title>
        <EmptyState
          title="Not a member any more"
          className="flex-1"
          action={
            <Button variant="outline" className="pointer-coarse:h-11" onClick={onClose}>
              Back to the list
            </Button>
          }
        >
          This person has left the workspace or was removed.
        </EmptyState>
      </>
    );
  }
  if (!member) {
    return (
      <>
        <Title>Member</Title>
        {error ? (
          <ErrorState
            title="This member could not be loaded"
            className="flex-1"
            onRetry={() => void refetch()}
            isRetrying={isFetching}
          >
            {describeError(error)}
          </ErrorState>
        ) : (
          <LoadingState className="flex-1">Loading the member…</LoadingState>
        )}
      </>
    );
  }
  return (
    <>
      {Boolean(error) && (
        <p
          role="status"
          className="type-small border-b border-status-warning-border bg-status-warning-background px-5 py-2.5 pr-14 text-status-warning-foreground"
        >
          This could not be updated and may be out of date.
        </p>
      )}
      <Member member={member} {...rightsOf(member)} {...actions} />
    </>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  // The value moves below its label when large text leaves no room beside it.
  <div className="flex flex-wrap gap-x-3 py-3.5">
    <dt className="type-small w-22 text-muted-foreground">{label}</dt>
    <dd className="type-small min-w-0 flex-1 basis-40 wrap-anywhere">{children}</dd>
  </div>
);

function Member({
  member,
  isSelf,
  isManaged,
  onChangeRole,
  onRemove,
  onLeave,
}: { member: MemberResponse } & MemberRights & Omit<MemberActions, 'onOpen'>) {
  const about = ASSIGNABLE_ROLES.find(({ id }) => id === member.role)?.text;
  return (
    <>
      <header className="flex items-start gap-3.5 px-5 pt-6 pr-14 pb-4">
        <Face person={member} className="size-11 text-sm" />
        <div className="min-w-0">
          <SheetTitle className="wrap-anywhere">
            {fullName(member)}
            {isSelf && <span className="font-normal text-muted-foreground"> (you)</span>}
          </SheetTitle>
          {member.email !== null && (
            <SheetDescription className="wrap-anywhere">{member.email}</SheetDescription>
          )}
        </div>
      </header>
      <dl className="divide-y border-y px-5">
        <Fact label="Role">
          <span className="font-medium">{ROLE_NAMES[member.role]}</span>
          <span className="mt-0.5 block text-muted-foreground">
            {about ?? 'Has every right in this workspace, and is the only one who can delete it.'}
          </span>
        </Fact>
        <Fact label="Joined">{formatDay(member.joinedAt)}</Fact>
      </dl>
      <div className="flex flex-wrap gap-2 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {isManaged && (
          <>
            <Button
              variant="outline"
              className="pointer-coarse:h-11"
              onClick={() => onChangeRole(member)}
            >
              Change role
            </Button>
            <Button
              variant="outline"
              className="h-auto min-h-9 max-w-full shrink whitespace-normal text-destructive hover:text-destructive pointer-coarse:min-h-11"
              onClick={() => onRemove(member)}
            >
              Remove from workspace
            </Button>
          </>
        )}
        {isSelf && (
          <Button variant="outline" className="pointer-coarse:h-11" onClick={onLeave}>
            Leave workspace
          </Button>
        )}
      </div>
    </>
  );
}
