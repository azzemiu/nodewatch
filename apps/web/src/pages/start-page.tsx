import { Navigate } from 'react-router';
import { DeletedLink } from './deleted-link';
import { AppPage } from '@/components/shared/app-page';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { usePageTitle } from '@/lib/use-page-title';
import { useWorkspaces } from '@/lib/workspaces/use-workspaces';
import { CreateWorkspace } from './create-workspace';
import { ReceivedInvitations } from './received-invitations';

/** For people without a workspace, new or not. */
export function StartPage() {
  usePageTitle('Get started');
  const { data: user } = useCurrentUser({ sharesRecent: true });
  const { data: workspaces } = useWorkspaces();
  // Also when somebody added the user while this page was open.
  if (workspaces && workspaces.length > 0) return <Navigate to="/app" replace />;
  return (
    <AppPage
      isNarrow
      title={user ? `Welcome, ${user.firstName}` : 'Welcome'}
      description="Everything in Nodewatch belongs to a workspace. Create one for your team to begin."
    >
      {/* First, so that nobody who was invited creates an empty workspace by mistake. */}
      <ReceivedInvitations isMain />
      <CreateWorkspace />
      <section aria-labelledby="about-workspaces">
        <h2 id="about-workspaces" className="type-h3 mb-3">
          How workspaces work
        </h2>
        <dl className="type-small grid gap-x-6 gap-y-4 sm:grid-cols-[9rem_1fr]">
          <dt className="font-medium">One per team</dt>
          <dd className="text-muted-foreground max-sm:-mt-3">
            A workspace holds the assets, incidents, tasks and people of one team or company. Nobody
            outside can see it.
          </dd>
          <dt className="font-medium">You own it</dt>
          <dd className="text-muted-foreground max-sm:-mt-3">
            You become the owner of what you create. You can be in several workspaces, with a
            different role in each.
          </dd>
          <dt className="font-medium">Missing one?</dt>
          <dd className="text-muted-foreground max-sm:-mt-3">
            Invitations for your email address appear above. If you used a workspace before, it was
            deleted or your access was removed, so ask its owner. What you have owned is in your{' '}
            <DeletedLink />.
          </dd>
        </dl>
      </section>
    </AppPage>
  );
}
