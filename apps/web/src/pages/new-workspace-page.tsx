import { Link } from 'react-router';
import { AppPage } from '@/components/shared/app-page';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/lib/use-page-title';
import { WORKSPACES_PATH } from '@/lib/workspaces/describe-workspace';
import { CreateWorkspace } from './create-workspace';

export function NewWorkspacePage() {
  usePageTitle('Create a workspace');
  return (
    <AppPage
      isNarrow
      title="Create a workspace"
      description="For another team or company. You become its owner, and nothing is shared between workspaces."
    >
      <CreateWorkspace
        cancel={
          <Button asChild variant="outline" size="lg" className="h-11 text-base sm:min-w-28">
            <Link to={WORKSPACES_PATH}>Cancel</Link>
          </Button>
        }
      />
    </AppPage>
  );
}
