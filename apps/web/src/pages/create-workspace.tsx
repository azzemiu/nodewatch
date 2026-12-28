import { type ReactNode, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Panel } from '@/components/shared/app-page';
import { ErrorState } from '@/components/shared/states';
import { Skeleton } from '@/components/ui/skeleton';
import { UnverifiedEmail } from '@/features/auth/unverified-email';
import { CreateWorkspaceForm } from '@/features/workspaces/create-workspace-form';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { workspacePath } from '@/lib/workspaces/describe-workspace';

/**
 * The form, or what is missing for it. The API creates workspaces only for people whose address
 * is verified, and refuses the request otherwise.
 */
export function CreateWorkspace({ cancel }: { cancel?: ReactNode }) {
  const navigate = useNavigate();
  const { data: user, error, isFetching, refetch } = useCurrentUser({ sharesRecent: true });
  // A request that already runs is enough.
  const refresh = useCallback(() => void refetch({ cancelRefetch: false }), [refetch]);

  if (!user) {
    return (
      <Panel className="p-5 sm:p-6">
        {error ? (
          <ErrorState
            title="Your account could not be loaded"
            onRetry={() => void refetch()}
            isRetrying={isFetching}
          >
            {describeError(error)}
          </ErrorState>
        ) : (
          <div role="status" className="flex h-45.5 flex-col gap-3">
            <span className="sr-only">Loading…</span>
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-11" />
          </div>
        )}
      </Panel>
    );
  }
  return (
    <Panel className="p-5 sm:p-6">
      {user.emailVerifiedAt ? (
        <CreateWorkspaceForm
          // Going back would otherwise lead to a form for something that already exists.
          onCreated={({ id }) => void navigate(workspacePath(id), { replace: true })}
          cancel={cancel}
        />
      ) : (
        <section aria-labelledby="verify-first">
          <h2 id="verify-first" className="type-h3 mb-1.5">
            Verify your email address first
          </h2>
          <UnverifiedEmail email={user.email} onRefresh={refresh}>
            Only verified addresses can create a workspace. Open the link in the email from us to{' '}
            <span className="font-medium wrap-anywhere text-foreground">{user.email}</span>. This
            page then continues by itself.
          </UnverifiedEmail>
          {cancel}
        </section>
      )}
    </Panel>
  );
}
