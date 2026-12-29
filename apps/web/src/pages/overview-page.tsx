import { RoomyButton } from '@/components/shared/roomy-button';
import { AppPage } from '@/components/shared/app-page';
import { Link } from 'react-router';
import { Fact, Facts } from '@/components/shared/facts';
import { formatDay } from '@/lib/format-day';
import {
  describeRole,
  ROLE_NAMES,
  rolesPath,
  settingsPath,
} from '@/lib/workspaces/describe-workspace';
import { usePageTitle } from '@/lib/use-page-title';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';

/** What is known about a workspace, until there is something to monitor. */
export function OverviewPage() {
  const { workspace } = useCurrentWorkspace();
  usePageTitle(workspace.name);
  return (
    <AppPage
      title={workspace.name}
      description="Monitoring is not available yet, so there is nothing to report here."
    >
      <section aria-labelledby="your-role">
        <h2 id="your-role" className="type-h3 mb-3">
          Your place here
        </h2>
        <Facts>
          <Fact label="Your role">{ROLE_NAMES[workspace.role]}</Fact>
          <Fact label="What it means">{describeRole(workspace.role)}</Fact>
          <Fact label="Workspace created">{formatDay(workspace.createdAt)}</Fact>
        </Facts>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { label: 'Roles and permissions', path: rolesPath(workspace.id) },
            { label: 'Workspace settings', path: settingsPath(workspace.id) },
          ].map(({ label, path }) => (
            <RoomyButton key={path} asChild variant="outline">
              <Link to={path}>{label}</Link>
            </RoomyButton>
          ))}
        </div>
      </section>
    </AppPage>
  );
}
