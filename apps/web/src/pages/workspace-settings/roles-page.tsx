import { RoomyButton } from '@/components/shared/roomy-button';
import { Link } from 'react-router';
import { SettingsSection } from '@/components/shared/settings-layout';
import { RoleMatrix, WhoManagesWhom } from '@/features/workspace-settings/role-matrix';
import { usePageTitle } from '@/lib/use-page-title';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { membersPath, ROLE_NAMES } from '@/lib/workspaces/describe-workspace';

export function RolesPage() {
  usePageTitle('Roles and permissions');
  const { workspace, may } = useCurrentWorkspace();
  const members = membersPath(workspace.id);
  return (
    <>
      <SettingsSection
        title="Roles and permissions"
        text={`Your role is ${ROLE_NAMES[workspace.role]}. Roles are the same in every workspace and cannot be changed.`}
      >
        <RoleMatrix />
        <p className="type-small mt-3 max-w-[64ch] text-pretty text-muted-foreground">
          Planned parts have no pages yet. Their permissions already belong to the roles, and take
          effect when the pages arrive. Everybody except the owner can leave the workspace.
        </p>
      </SettingsSection>
      <SettingsSection
        title="Who manages whom"
        text="To change a role, somebody must be allowed to manage both the old and the new one. Nobody changes their own role."
      >
        <WhoManagesWhom />
        <div className="mt-3 flex flex-wrap gap-2">
          <RoomyButton asChild variant="outline">
            <Link to={members}>Members</Link>
          </RoomyButton>
          {may('members:manage') && (
            <RoomyButton asChild variant="outline">
              <Link to={`${members}?view=invitations`}>Invitations</Link>
            </RoomyButton>
          )}
        </div>
      </SettingsSection>
    </>
  );
}
