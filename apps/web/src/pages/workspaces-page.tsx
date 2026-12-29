import { LayoutGrid, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { AppPage, PagePlaceholder, Panel } from '@/components/shared/app-page';
import { Notice } from '@/components/shared/notice';
import { RoomyButton } from '@/components/shared/roomy-button';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { WorkspaceList } from '@/features/workspaces/workspace-list';
import { describeError } from '@/lib/describe-error';
import { usePageTitle } from '@/lib/use-page-title';
import { NEW_WORKSPACE_PATH } from '@/lib/workspaces/describe-workspace';
import { useWorkspaces } from '@/lib/workspaces/use-workspaces';
import { DeletedLink } from './deleted-link';
import { ReceivedInvitations } from './received-invitations';

export function WorkspacesPage() {
  usePageTitle('Your workspaces');
  const { data: workspaces, error, isFetching, refetch } = useWorkspaces();
  if (!workspaces && !error) return <PagePlaceholder label="Loading your workspaces…" />;

  const retry = { onRetry: () => void refetch(), isRetrying: isFetching };
  const create = (
    <RoomyButton asChild>
      <Link to={NEW_WORKSPACE_PATH}>
        <Plus aria-hidden="true" />
        Create workspace
      </Link>
    </RoomyButton>
  );
  return (
    <>
      {workspaces && error && (
        <Notice title="This list may be out of date" {...retry}>
          {describeError(error)}
        </Notice>
      )}
      <AppPage
        title="Your workspaces"
        description="Open one to continue. Each has its own members and data."
        actions={workspaces?.length ? create : undefined}
      >
        <ReceivedInvitations />
        {!workspaces ? (
          <Panel>
            <ErrorState title="Your workspaces could not be loaded" {...retry}>
              {describeError(error)}
            </ErrorState>
          </Panel>
        ) : workspaces.length > 0 ? (
          <WorkspaceList workspaces={workspaces} />
        ) : (
          <Panel>
            <EmptyState Icon={LayoutGrid} title="You are not in a workspace yet" action={create}>
              A workspace holds the assets, incidents, tasks and people of one team.
            </EmptyState>
          </Panel>
        )}
        <p className="type-small text-muted-foreground">
          Missing one that you owned? Look at your <DeletedLink />.
        </p>
      </AppPage>
    </>
  );
}
