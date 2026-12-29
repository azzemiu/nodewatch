import type { MemberResponse, WorkspaceRole } from '@nodewatch/shared';
import { Search, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/shared/app-page';
import { OutdatedList, RowsPlaceholder } from '@/components/shared/list-states';
import { Pick } from '@/components/shared/pick';
import { ShowMore } from '@/components/shared/show-more';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { describeError } from '@/lib/describe-error';
import { useSettled } from '@/lib/use-settled';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { ROLE_NAMES } from '@/lib/workspaces/describe-workspace';
import { useUserId } from '@/lib/workspaces/workspace-cache';
import { MemberDetails } from './member-details';
import { type MemberActions, type MemberRights, MemberTable } from './member-table';
import { useMembers } from './use-members';

const ROLE_FILTER: { id: WorkspaceRole | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All roles' },
  { id: 'OWNER', label: ROLE_NAMES.OWNER },
  { id: 'ADMIN', label: ROLE_NAMES.ADMIN },
  { id: 'MEMBER', label: ROLE_NAMES.MEMBER },
  { id: 'VIEWER', label: ROLE_NAMES.VIEWER },
];
/** The limit of the API. */
const SEARCH_MAX_LENGTH = 100;
const TYPING_PAUSE_MS = 250;

interface MembersViewProps extends Omit<MemberActions, 'onOpen'> {
  memberId: string | undefined;
  onOpen: (id: string | undefined) => void;
  /** Missing for people who may not invite. */
  onInvite: (() => void) | undefined;
}

/** The members with their search, and the details of one. */
export function MembersView({ memberId, onOpen, onInvite, ...actions }: MembersViewProps) {
  const userId = useUserId();
  const { may, mayManage } = useCurrentWorkspace();
  const seesEmails = may('members:view-emails');
  const [text, setText] = useState('');
  const [role, setRole] = useState<WorkspaceRole | 'ALL'>('ALL');
  // Pasted text can contain signs that nobody sees and the API rejects.
  const entry = text.replace(/\p{Cc}/gu, ' ').trim();
  const isTooLong = [...entry].length > SEARCH_MAX_LENGTH;
  const settled = useSettled(isTooLong ? '' : entry, TYPING_PAUSE_MS);
  // Without a text, there is nothing to wait for.
  const search = entry === '' ? '' : settled;
  const list = useMembers({ search, role: role === 'ALL' ? undefined : role });
  const { members, error, isPlaceholderData, isFetching, hasNextPage } = list;
  const isFiltered = search !== '' || role !== 'ALL';

  const rightsOf = (member: MemberResponse): MemberRights => {
    const isSelf = member.userId === userId;
    return { isSelf, isManaged: !isSelf && mayManage(member.role) };
  };
  const clear = () => {
    setText('');
    setRole('ALL');
  };
  const label = seesEmails ? 'Search names and email addresses' : 'Search names';
  const isAlone = !isFiltered && !hasNextPage && members?.length === 1 && !isPlaceholderData;
  return (
    <div className="flex flex-col gap-3">
      <div role="search" aria-label="Members" className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={label}
            placeholder={label}
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={({ target }) => setText(target.value)}
            aria-invalid={isTooLong || undefined}
            aria-describedby={isTooLong ? 'search-problem' : undefined}
            className="bg-card pl-9 pointer-coarse:h-11"
          />
        </div>
        <Pick label="Role" value={role} options={ROLE_FILTER} onChange={setRole} />
        {(entry !== '' || role !== 'ALL') && (
          <Button variant="ghost" className="pointer-coarse:h-11" onClick={clear}>
            Clear
          </Button>
        )}
      </div>
      {isTooLong && (
        <p id="search-problem" role="status" className="type-small text-destructive">
          Use up to {SEARCH_MAX_LENGTH} characters.
        </p>
      )}
      <Panel className="overflow-hidden">
        {!members ? (
          error ? (
            <ErrorState
              title="The members could not be loaded"
              onRetry={() => void list.refetch()}
              isRetrying={isFetching}
            >
              {describeError(error)}
            </ErrorState>
          ) : (
            <RowsPlaceholder label="Loading the members…" />
          )
        ) : members.length === 0 ? (
          <EmptyState
            title="Nobody matches"
            action={
              <Button variant="outline" size="sm" className="pointer-coarse:h-11" onClick={clear}>
                Clear the filters
              </Button>
            }
          >
            {seesEmails
              ? 'Try a part of the name or of the email address.'
              : 'Try a part of the name.'}
          </EmptyState>
        ) : (
          <>
            <MemberTable
              members={members}
              rightsOf={rightsOf}
              hasEmails={seesEmails}
              isOutdated={isPlaceholderData}
              onOpen={(member) => onOpen(member.userId)}
              {...actions}
            />
            {hasNextPage && !isPlaceholderData && (
              <ShowMore
                what="members"
                onClick={() => void list.fetchNextPage()}
                isLoading={list.isFetchingNextPage}
                problem={list.isFetchNextPageError ? describeError(error) : undefined}
              />
            )}
          </>
        )}
      </Panel>
      {members && error && !list.isFetchNextPageError && (
        <OutdatedList onRetry={() => void list.refetch()} isRetrying={isFetching}>
          {describeError(error)}
        </OutdatedList>
      )}
      {isAlone && (
        <EmptyState
          Icon={UsersRound}
          title="Nobody else is here yet"
          action={
            onInvite && (
              <Button variant="outline" className="pointer-coarse:h-11" onClick={onInvite}>
                Invite somebody
              </Button>
            )
          }
        >
          {onInvite
            ? 'Invite people by their email address. Each one gets a role that decides what they can do.'
            : 'The owner and admins can invite people.'}
        </EmptyState>
      )}
      {/* The table changes without a word otherwise. */}
      <p role="status" className="sr-only">
        {isFiltered && members && !isPlaceholderData
          ? `${members.length}${hasNextPage ? ' or more' : ''} found`
          : ''}
      </p>
      <MemberDetails
        memberId={memberId}
        known={members?.find((member) => member.userId === memberId)}
        rightsOf={rightsOf}
        onClose={() => onOpen(undefined)}
        {...actions}
      />
    </div>
  );
}
