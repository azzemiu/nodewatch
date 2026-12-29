import { Mail } from 'lucide-react';
import { useCallback } from 'react';
import { Panel } from '@/components/shared/app-page';
import { SettingsSection } from '@/components/shared/settings-layout';
import { EmptyState } from '@/components/shared/states';
import { UnverifiedEmail } from '@/features/auth/unverified-email';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { usePageTitle } from '@/lib/use-page-title';
import { ReceivedInvitations } from '../received-invitations';

export function InvitationsPage() {
  usePageTitle('Invitations');
  const { data: user, refetch } = useCurrentUser({ sharesRecent: true });
  // A request that already runs is enough.
  const refresh = useCallback(() => void refetch({ cancelRefetch: false }), [refetch]);
  if (user && !user.emailVerifiedAt) {
    return (
      <SettingsSection title="Invitations">
        <Panel className="p-5 sm:p-6">
          <UnverifiedEmail email={user.email} onRefresh={refresh}>
            Verify your email address first. Invitations belong to an address, so they appear here
            only when it is certain that it is yours.
          </UnverifiedEmail>
        </Panel>
      </SettingsSection>
    );
  }
  return (
    <ReceivedInvitations
      isMain
      empty={
        <SettingsSection title="Invitations">
          <Panel>
            <EmptyState Icon={Mail} title="No open invitations">
              When somebody invites you to a workspace, you can accept or decline here.
            </EmptyState>
          </Panel>
        </SettingsSection>
      }
    />
  );
}
