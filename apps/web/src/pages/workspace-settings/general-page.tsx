import { RoomyButton } from '@/components/shared/roomy-button';
import { Link } from 'react-router';
import { CopyButton } from '@/components/shared/copy-button';
import { Fact, Facts } from '@/components/shared/facts';
import { SettingsSection } from '@/components/shared/settings-layout';
import { OwnerName } from '@/features/members/owner-name';
import { RenameForm } from '@/features/workspace-settings/rename-form';
import { formatDay } from '@/lib/format-day';
import { usePageTitle } from '@/lib/use-page-title';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { dangerZonePath, membersPath, ROLE_NAMES } from '@/lib/workspaces/describe-workspace';

export function GeneralSettingsPage() {
  usePageTitle('General settings');
  const { workspace, may } = useCurrentWorkspace();
  return (
    <>
      <SettingsSection title="General">
        <RenameForm />
      </SettingsSection>
      <SettingsSection title="Details">
        <Facts>
          <Fact label="Your role">{ROLE_NAMES[workspace.role]}</Fact>
          <Fact label="Created">{formatDay(workspace.createdAt)}</Fact>
          <Fact label="Identifier" action={<CopyButton value={workspace.id} what="identifier" />}>
            <span className="type-code text-muted-foreground">{workspace.id}</span>
          </Fact>
        </Facts>
      </SettingsSection>
      <SettingsSection
        title="Ownership"
        text="A workspace has exactly one owner, the only one who can manage admins, transfer the ownership, and delete or restore the workspace."
      >
        <Facts>
          <Fact label="Owner">
            <OwnerName />
          </Fact>
        </Facts>
        <div className="mt-3 flex flex-wrap gap-2">
          <RoomyButton asChild variant="outline">
            <Link to={membersPath(workspace.id)}>Members</Link>
          </RoomyButton>
          {may('ownership:transfer') && (
            <RoomyButton asChild variant="outline">
              <Link to={dangerZonePath(workspace.id)}>Transfer the ownership</Link>
            </RoomyButton>
          )}
        </div>
      </SettingsSection>
    </>
  );
}
