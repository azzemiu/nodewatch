import { Navigate } from 'react-router';
import { PagePlaceholder } from '@/components/shared/app-page';
import { ErrorState } from '@/components/shared/states';
import { useAuth } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { usePageTitle } from '@/lib/use-page-title';
import { WORKSPACES_PATH, workspacePath } from '@/lib/workspaces/describe-workspace';
import { readLastWorkspace } from '@/lib/workspaces/last-workspace';
import { useWorkspaces } from '@/lib/workspaces/use-workspaces';

/** Where everybody arrives after signing in. Shows nothing itself, and leads to the right place. */
export function AppEntryPage() {
  usePageTitle();
  const auth = useAuth();
  const { data: workspaces, error, isFetching, refetch } = useWorkspaces();
  if (!workspaces) {
    return error ? (
      <ErrorState
        title="Your workspaces could not be loaded"
        onRetry={() => void refetch()}
        isRetrying={isFetching}
        className="min-h-96"
      >
        {describeError(error)}
      </ErrorState>
    ) : (
      <PagePlaceholder label="Loading your workspaces…" />
    );
  }
  const lastId = auth.status === 'authenticated' ? readLastWorkspace(auth.userId) : undefined;
  const target =
    workspaces.find(({ id }) => id === lastId) ??
    (workspaces.length === 1 ? workspaces[0] : undefined);
  if (target) return <Navigate to={workspacePath(target.id)} replace />;
  return <Navigate to={workspaces.length === 0 ? '/app/start' : WORKSPACES_PATH} replace />;
}
