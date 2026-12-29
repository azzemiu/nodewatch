import type { InvitationStatus } from '@nodewatch/shared';
import { MailPlus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/shared/app-page';
import { OutdatedList, RowsPlaceholder } from '@/components/shared/list-states';
import { Pick } from '@/components/shared/pick';
import { ShowMore } from '@/components/shared/show-more';
import { RoomyButton } from '@/components/shared/roomy-button';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { describeError } from '@/lib/describe-error';
import { STATUS_NAMES } from './describe-invitation';
import { InvitationList } from './invitation-list';
import { useInvitations } from './use-invitations';

const STATUS_FILTER: { id: InvitationStatus | 'ALL'; label: string }[] = [
  { id: 'PENDING', label: STATUS_NAMES.PENDING },
  { id: 'EXPIRED', label: STATUS_NAMES.EXPIRED },
  { id: 'ACCEPTED', label: STATUS_NAMES.ACCEPTED },
  { id: 'DECLINED', label: STATUS_NAMES.DECLINED },
  { id: 'REVOKED', label: STATUS_NAMES.REVOKED },
  { id: 'ALL', label: 'All invitations' },
];

/** The invitations of the workspace, and what happens to their emails. */
export function InvitationsView({ onInvite }: { onInvite: () => void }) {
  const [status, setStatus] = useState<InvitationStatus | 'ALL'>('PENDING');
  const list = useInvitations(status === 'ALL' ? undefined : status);
  const { invitations, error, isFetching } = list;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pick label="Status" value={status} options={STATUS_FILTER} onChange={setStatus} />
        <Button
          variant="ghost"
          className="pointer-coarse:h-11"
          isLoading={isFetching && !list.isFetchingNextPage}
          onClick={() => void list.refetch()}
        >
          <RefreshCw aria-hidden="true" />
          Refresh
        </Button>
        <p className="type-small min-w-0 flex-1 basis-60 text-muted-foreground sm:text-right">
          Sending one again replaces its link.
        </p>
      </div>
      <Panel className="overflow-hidden">
        {!invitations ? (
          error ? (
            <ErrorState
              title="The invitations could not be loaded"
              onRetry={() => void list.refetch()}
              isRetrying={isFetching}
            >
              {describeError(error)}
            </ErrorState>
          ) : (
            <RowsPlaceholder label="Loading the invitations…" />
          )
        ) : invitations.length === 0 ? (
          <EmptyState
            Icon={MailPlus}
            title={
              status === 'PENDING'
                ? 'No open invitations'
                : status === 'ALL'
                  ? 'No invitations yet'
                  : 'No invitations with this status'
            }
            action={
              <RoomyButton variant="outline" onClick={onInvite}>
                Invite somebody
              </RoomyButton>
            }
          >
            People accept with an account that has the invited email address.
          </EmptyState>
        ) : (
          <>
            <InvitationList invitations={invitations} />
            {list.hasNextPage && (
              <ShowMore
                what="invitations"
                onClick={() => void list.fetchNextPage()}
                isLoading={list.isFetchingNextPage}
                problem={list.isFetchNextPageError ? describeError(error) : undefined}
              />
            )}
          </>
        )}
      </Panel>
      {invitations && error && !list.isFetchNextPageError && (
        <OutdatedList onRetry={() => void list.refetch()} isRetrying={isFetching}>
          {describeError(error)}
        </OutdatedList>
      )}
    </div>
  );
}
