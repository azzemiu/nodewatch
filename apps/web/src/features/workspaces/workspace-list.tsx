import type { WorkspaceResponse } from '@nodewatch/shared';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { Panel } from '@/components/shared/app-page';
import { ROLE_NAMES, workspacePath } from '@/lib/workspaces/describe-workspace';
import { formatDay } from '@/lib/format-day';

/** All workspaces of the user. The whole row is the link. */
export function WorkspaceList({ workspaces }: { workspaces: WorkspaceResponse[] }) {
  return (
    <Panel className="overflow-hidden">
      <ul className="divide-y">
        {workspaces.map(({ id, name, role, createdAt }) => (
          <li key={id}>
            <Link
              to={workspacePath(id)}
              className="flex min-h-11 items-center gap-4 px-4 py-(--density-row) transition-colors hover:bg-accent focus-visible:-outline-offset-2"
            >
              <span className="min-w-0 flex-1">
                <span className="type-h4 block wrap-anywhere">{name}</span>
                <span className="type-caption block text-muted-foreground">
                  {ROLE_NAMES[role]}
                  <span aria-hidden="true"> · </span>
                  <span className="sr-only">, </span>
                  created on {formatDay(createdAt)}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
