import { type ReactNode, useCallback, useState } from 'react';
import { Panel } from '@/components/shared/app-page';
import { ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { UnconfirmedEmail } from '@/features/auth/unverified-email';
import { ReceivedList } from '@/features/invitations/received-list';
import {
  needsConfirmation,
  useReceivedInvitations,
} from '@/features/invitations/use-received-invitations';
import { describeError } from '@/lib/describe-error';
import { useOpenJoined } from './use-open-joined';

interface ReceivedInvitationsProps {
  /**
   * The page is mostly about invitations, so it shows that it looks for them, and what is needed
   * to see them. Other pages mention them only when there are some.
   */
  isMain?: boolean;
  /** For somebody without an invitation. */
  empty?: ReactNode;
}

/** The invitations of the user, or what is missing to see them. */
export function ReceivedInvitations({ isMain = false, empty }: ReceivedInvitationsProps) {
  const { data, error, isPending, isFetching, isEnabled, refetch } = useReceivedInvitations();
  const openJoined = useOpenJoined({ replaces: isMain });
  // A request that already runs is enough.
  const refresh = useCallback(() => void refetch({ cancelRefetch: false }), [refetch]);

  // Without a verified address, the page explains that first.
  if (!isEnabled) return null;
  if (needsConfirmation(error)) return <OldConfirmation isOpen={isMain} onRefresh={refresh} />;
  if (!data) {
    if (error) {
      return isMain ? (
        <Panel>
          <ErrorState
            title="Your invitations could not be loaded"
            onRetry={refresh}
            isRetrying={isFetching}
          >
            {describeError(error)}
          </ErrorState>
        </Panel>
      ) : null;
    }
    return isMain && isPending ? (
      <div role="status">
        <span className="sr-only">Looking for invitations…</span>
        <Skeleton className="h-34 rounded-xl" />
      </div>
    ) : null;
  }
  if (data.length === 0) return empty;
  return (
    <section aria-labelledby="received-invitations">
      <h2 id="received-invitations" className="type-h3 mb-3">
        {data.length === 1 ? 'You have an invitation' : 'You have invitations'}
      </h2>
      <ReceivedList invitations={data} onAccepted={(workspace) => void openJoined(workspace)} />
      {data.some(({ confirmationRequired }) => confirmationRequired) && (
        <Panel className="mt-3 p-5">
          <UnconfirmedEmail onRefresh={refresh}>
            To accept as Admin, use the link in the invitation, or confirm your email address again.
          </UnconfirmedEmail>
        </Panel>
      )}
    </section>
  );
}

/** The API does not say whether there are invitations, so neither does this. */
function OldConfirmation({ isOpen, onRefresh }: { isOpen: boolean; onRefresh: () => void }) {
  const [isShown, setShown] = useState(isOpen);
  if (!isShown) {
    return (
      <p className="type-small text-muted-foreground">
        Expecting an invitation?{' '}
        <Button
          variant="link"
          className="h-auto p-0 pointer-coarse:min-h-11"
          onClick={() => setShown(true)}
        >
          Look for invitations
        </Button>
      </p>
    );
  }
  return (
    <Panel className="p-5 sm:p-6">
      <section aria-labelledby="confirm-address">
        <h2 id="confirm-address" className="type-h3 mb-1.5">
          Looking for an invitation?
        </h2>
        <UnconfirmedEmail onRefresh={onRefresh}>
          You confirmed your email address a while ago. Confirm it again to see whether somebody has
          invited you, or open the link in the invitation.
        </UnconfirmedEmail>
      </section>
    </Panel>
  );
}
