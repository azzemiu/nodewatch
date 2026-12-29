import { Link } from 'react-router';
import { DELETED_WORKSPACES_PATH } from '@/lib/account-paths';

/** For sentences about a workspace that somebody misses. */
export const DeletedLink = () => (
  <Link
    to={DELETED_WORKSPACES_PATH}
    className="inline-flex items-center text-foreground underline underline-offset-4 pointer-coarse:min-h-11"
  >
    deleted workspaces
  </Link>
);
