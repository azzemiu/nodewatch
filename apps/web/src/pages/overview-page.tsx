import { AppPage } from '@/components/shared/app-page';
import { WorkspaceFacts } from '@/features/workspaces/workspace-facts';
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
      <WorkspaceFacts workspace={workspace} />
    </AppPage>
  );
}
