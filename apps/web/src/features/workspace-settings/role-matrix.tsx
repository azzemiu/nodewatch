import type { WorkspacePermission, WorkspaceRole } from '@nodewatch/shared';
import { canManageRole, permissionsOf } from '@nodewatch/domain';
import { Check, Minus } from 'lucide-react';
import { Fact, Facts } from '@/components/shared/facts';
import { Panel } from '@/components/shared/app-page';
import { cn } from '@/lib/utils';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { ROLE_NAMES } from '@/lib/workspaces/describe-workspace';
import { ROLES } from '@/lib/workspaces/workspace-api';
import { PERMISSION_GROUPS } from './permission-texts';

function Answer({ isAllowed }: { isAllowed: boolean }) {
  const Icon = isAllowed ? Check : Minus;
  return (
    <>
      <Icon
        aria-hidden="true"
        className={cn('mx-auto size-4', isAllowed ? 'text-foreground' : 'text-muted-foreground')}
      />
      <span className="sr-only">{isAllowed ? 'Yes' : 'No'}</span>
    </>
  );
}

/**
 * All roles beside each other. The rules come from `packages/domain`, which the API uses as well.
 * For the own role, the answer of the API counts, because it decides about the requests.
 */
export function RoleMatrix() {
  const { workspace } = useCurrentWorkspace();
  const allowed = (role: WorkspaceRole, permission: WorkspacePermission) =>
    (role === workspace.role ? workspace.permissions : permissionsOf(role)).includes(permission);
  return (
    // Large text can need more room than a phone has. The keyboard can scroll it, too.
    <Panel className="overflow-hidden">
      <div
        role="region"
        aria-label="Permissions of the roles"
        tabIndex={0}
        // Positioned, because it has to contain the texts for screen readers.
        className="relative overflow-x-auto focus-visible:-outline-offset-2"
      >
        <table className="type-small w-full min-w-70 table-fixed sm:min-w-110 border-collapse">
          <thead>
            <tr className="border-b">
              <th scope="col" className="px-3 py-2.5 text-left align-bottom font-normal sm:px-4">
                <span className="text-muted-foreground">Permission</span>
              </th>
              {ROLES.map((role) => {
                const isOwn = role === workspace.role;
                return (
                  <th
                    key={role}
                    scope="col"
                    className={cn(
                      'type-caption w-12 px-0 py-2.5 max-sm:tracking-tight text-center align-bottom font-medium sm:w-20 sm:text-sm',
                      isOwn && 'bg-accent',
                    )}
                  >
                    {isOwn && <span className="block font-normal">You</span>}
                    {ROLE_NAMES[role]}
                  </th>
                );
              })}
            </tr>
          </thead>
          {PERMISSION_GROUPS.map(({ title, isPlanned, rows }) => (
            <tbody key={title} className="border-b last:border-0 [&>tr:last-child>*]:pb-3">
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={ROLES.length + 1}
                  className="px-3 pt-4 pb-1 text-left font-medium sm:px-4"
                >
                  {title}
                  {isPlanned && (
                    <span className="type-caption ml-2 font-normal text-muted-foreground">
                      Planned
                    </span>
                  )}
                </th>
              </tr>
              {rows.map(({ text, permission, note }) => (
                <tr key={text}>
                  <th
                    scope="row"
                    className="px-3 py-1.5 text-left font-normal hyphens-auto text-muted-foreground sm:px-4"
                  >
                    {text}
                    {note && <span className="type-caption block">{note}</span>}
                  </th>
                  {ROLES.map((role) => (
                    <td
                      key={role}
                      className={cn('text-center', role === workspace.role && 'bg-accent')}
                    >
                      <Answer isAllowed={allowed(role, permission)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </Panel>
  );
}

const joinRoles = (roles: WorkspaceRole[]) => roles.map((role) => ROLE_NAMES[role]).join(' and ');

/** The permission for members depends on the role of the other person, too. */
export function WhoManagesWhom() {
  return (
    <Facts>
      {ROLES.map((role) => {
        const managers = ROLES.filter((actor) => canManageRole(actor, role));
        return (
          <Fact key={role} label={ROLE_NAMES[role]}>
            {managers.length > 0
              ? `Managed by ${joinRoles(managers)}`
              : 'Managed by nobody. Changes only by a transfer of the ownership'}
          </Fact>
        );
      })}
    </Facts>
  );
}
