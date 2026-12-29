import { Outlet } from 'react-router';
import { SettingsLayout } from '@/components/shared/settings-layout';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { dangerZonePath, rolesPath, settingsPath } from '@/lib/workspaces/describe-workspace';

/** Everything about the open workspace. Members have their own page in the navigation. */
export function WorkspaceSettingsLayout() {
  const { workspace } = useCurrentWorkspace();
  return (
    <SettingsLayout
      title="Settings"
      description={workspace.name}
      label="Settings of the workspace"
      links={[
        { label: 'General', path: settingsPath(workspace.id) },
        { label: 'Roles and permissions', path: rolesPath(workspace.id) },
        { label: 'Danger zone', path: dangerZonePath(workspace.id) },
      ]}
    >
      <Outlet />
    </SettingsLayout>
  );
}
