import { useEffect } from 'react';
import { Link, Outlet, useParams } from 'react-router';
import { PagePlaceholder } from '@/components/shared/app-page';
import { MessageScreen } from '@/components/shared/message-screen';
import { Notice } from '@/components/shared/notice';
import { ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { usePageTitle } from '@/lib/use-page-title';
import { CurrentWorkspaceContext } from '@/lib/workspaces/current-workspace';
import { WORKSPACES_PATH } from '@/lib/workspaces/describe-workspace';
import { saveLastWorkspace } from '@/lib/workspaces/last-workspace';
import { parseWorkspaceId, useWorkspace } from '@/lib/workspaces/use-workspaces';

/** The same for every reason, because the API does not say which one it is. */
function Missing() {
  usePageTitle('Workspace not available');
  return (
    <div role="status">
      <MessageScreen
        title="This workspace is not available"
        actions={
          <Button asChild className="pointer-coarse:h-11">
            <Link to={WORKSPACES_PATH}>Your workspaces</Link>
          </Button>
        }
      >
        <p>
          It does not exist, it was deleted, or you do not have access to it. If you expected to see
          it, ask the owner of the workspace.
        </p>
      </MessageScreen>
    </div>
  );
}

function OpenWorkspace({ workspaceId }: { workspaceId: string | undefined }) {
  const auth = useAuth();
  const userId = auth.status === 'authenticated' ? auth.userId : undefined;
  const state = useWorkspace(workspaceId);
  const isReady = state.status === 'ready';
  useEffect(() => {
    if (isReady && userId && workspaceId) saveLastWorkspace(userId, workspaceId);
  }, [isReady, userId, workspaceId]);

  switch (state.status) {
    case 'loading':
      return <PagePlaceholder label="Loading the workspace…" />;
    case 'missing':
      return <Missing />;
    case 'failed':
      return (
        <ErrorState
          title="The workspace could not be loaded"
          onRetry={state.retry}
          isRetrying={state.isRetrying}
          className="min-h-96"
        >
          {describeError(state.error)}
        </ErrorState>
      );
    case 'ready':
      return (
        <CurrentWorkspaceContext value={state.workspace}>
          {Boolean(state.error) && (
            <Notice
              title="This page may be out of date"
              onRetry={state.retry}
              isRetrying={state.isRetrying}
            >
              {describeError(state.error)}
            </Notice>
          )}
          <Outlet />
        </CurrentWorkspaceContext>
      );
  }
}

/** Loads the workspace in the address for its pages. The address alone decides which one is open. */
export function WorkspaceLayout() {
  const workspaceId = parseWorkspaceId(useParams()['workspaceId']);
  // The key also removes the state of the pages, such as a half-written text.
  return <OpenWorkspace key={workspaceId} workspaceId={workspaceId} />;
}
