import { RECOVERY_PERIOD_DAYS } from '@nodewatch/domain';
import { SettingsSection } from '@/components/shared/settings-layout';
import { DeletedWorkspaces } from '@/features/workspaces/deleted-workspaces';
import { usePageTitle } from '@/lib/use-page-title';

export function DeletedWorkspacesPage() {
  usePageTitle('Deleted workspaces');
  return (
    <SettingsSection
      title="Deleted workspaces"
      text={`Only the owner can restore a workspace, within ${RECOVERY_PERIOD_DAYS} days.`}
    >
      <DeletedWorkspaces />
    </SettingsSection>
  );
}
