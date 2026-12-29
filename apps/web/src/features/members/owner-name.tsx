import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { fullName } from '@/lib/workspaces/describe-workspace';
import { useOwner } from './use-members';

/** Who owns the workspace. For the owner, the own profile already knows the name. */
export function OwnerName() {
  const isOwn = useCurrentWorkspace().workspace.role === 'OWNER';
  const { data: user, error: profileError } = useCurrentUser({ sharesRecent: true });
  const { data: owner, error } = useOwner({ isNeeded: !isOwn });
  const person = isOwn ? user : owner;
  if (person) {
    return (
      <>
        {fullName(person)}
        {isOwn && <span className="text-muted-foreground"> (you)</span>}
      </>
    );
  }
  if (isOwn && profileError) return 'You';
  return error || person === null ? (
    'Could not be loaded'
  ) : (
    <>
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-4 w-32" />
    </>
  );
}
