import { Mail, Plus, SlidersHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useApp } from './app';
import { useDialog } from './dialogs';
import { conditionAt, countHealth, healthLine, roleLabel, stageOf, type Workspace } from './model';
import { HealthIcon, OptionList } from './parts';
import { myRole } from './store';

export function useWorkspaceHealth(workspace: Workspace) {
  const { now } = useApp();
  const counts = countHealth(workspace.assets.map((asset) => conditionAt(asset, now)));
  const health = (['DOWN', 'DEGRADED', 'UNKNOWN', 'HEALTHY'] as const).find(
    (entry) => counts[entry] > 0,
  );
  return { counts, health: health ?? 'NONE', text: healthLine(counts) } as const;
}

/** Name and role on one line, and the health on its own, so that each can be scanned alone. */
function Entry({ workspace }: { workspace: Workspace }) {
  const { health, text } = useWorkspaceHealth(workspace);
  const open = workspace.incidents.filter((incident) => stageOf(incident) === 'OPEN').length;
  return (
    <span className="block py-1">
      <span className="flex items-baseline justify-between gap-3">
        <span className="truncate font-medium">{workspace.name}</span>
        <span className="type-caption shrink-0 text-muted-foreground">
          {roleLabel(myRole(workspace))}
        </span>
      </span>
      <span className="type-caption mt-1 flex items-center gap-2 text-muted-foreground">
        <HealthIcon health={health} className="size-3.5" />
        <span className="truncate">{text}</span>
        {open > 0 && (
          <span className="ml-auto shrink-0 font-medium text-foreground">{open} unanswered</span>
        )}
      </span>
    </span>
  );
}

export function WorkspaceSwitcher({
  isOpen,
  onOpenChange,
  side,
  children,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  side: 'bottom' | 'right';
  children: ReactNode;
}) {
  const { workspaces, workspace, world, go, screen } = useApp();
  const show = useDialog();
  const received = world.received.length;
  const action =
    'type-small flex h-9 w-full items-center gap-3 rounded-sm px-2 text-left transition-colors hover:bg-accent pointer-coarse:h-11';
  const run = (next: () => void) => () => {
    onOpenChange(false);
    next();
  };
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        aria-label="Workspaces"
        className="w-88 max-w-[calc(100vw-1rem)] gap-0 p-0"
      >
        {workspaces.length > 0 ? (
          <OptionList
            label="Switch workspace"
            searchFrom={7}
            value={workspace.id}
            options={workspaces.map((entry) => ({
              id: entry.id,
              label: entry.name,
              hint: roleLabel(myRole(entry)),
              node: <Entry workspace={entry} />,
            }))}
            onSelect={(id) => {
              onOpenChange(false);
              // Pages about the person stay, and an open item belongs to the old workspace.
              go({ ws: id, screen: screen === 'workspaces' ? 'overview' : screen });
            }}
          />
        ) : (
          <p className="type-small px-3 py-3 text-muted-foreground">
            You are not in a workspace yet.
          </p>
        )}
        <div className="border-t p-1.5">
          <button
            type="button"
            className={action}
            onClick={run(() => show({ type: 'create-workspace' }))}
          >
            <Plus aria-hidden="true" className="size-4 text-muted-foreground" />
            Create workspace
          </button>
          {received > 0 && (
            <button
              type="button"
              className={action}
              onClick={run(() => go({ screen: 'workspaces' }))}
            >
              <Mail aria-hidden="true" className="size-4 text-muted-foreground" />
              View invitations
              <span className="type-caption ml-auto rounded-full bg-primary px-1.5 font-medium text-primary-foreground tabular-nums">
                {received}
              </span>
            </button>
          )}
          <button
            type="button"
            className={action}
            onClick={run(() => go({ screen: 'workspaces' }))}
          >
            <SlidersHorizontal aria-hidden="true" className="size-4 text-muted-foreground" />
            Manage workspaces
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
