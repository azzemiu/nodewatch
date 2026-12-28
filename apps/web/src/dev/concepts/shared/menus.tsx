import { Bell, Check, LogOut, Settings, SlidersHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTheme } from '@/features/theme/theme-context';
import type { ThemePreference } from '@/features/theme/theme-storage';
import { cn } from '@/lib/utils';
import {
  canManageRole,
  canWork,
  feedOf,
  type Member,
  moment,
  type Role,
  ROLES,
  roleLabel,
  type Task,
  TASK_STATES,
} from './model';
import { Face, TaskIcon } from './parts';
import { useApp } from './use-app';

export function onlyInPrototype(what: string) {
  toast(`${what} is not part of this prototype`, {
    description: 'The control shows where it will be.',
  });
}

type Side = 'top' | 'bottom' | 'right';

export function AccountMenu({ children, side = 'bottom' }: { children: ReactNode; side?: Side }) {
  const { me, go, isClean, hasWorkspace } = useApp();
  const { preference, setPreference } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        side={side}
        align={side === 'right' ? 'end' : side === 'top' ? 'start' : 'end'}
        className="w-64"
      >
        <DropdownMenuLabel>
          {me.name}
          <span className="block font-normal text-muted-foreground">{me.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="type-caption text-muted-foreground">Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={preference}
          onValueChange={(value) => setPreference(value as ThemePreference)}
        >
          {(['light', 'dark', 'system'] as const).map((theme) => (
            <DropdownMenuRadioItem
              key={theme}
              value={theme}
              className="capitalize"
              // Stays open, so that the result can be compared.
              onSelect={(event) => event.preventDefault()}
            >
              {theme}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {hasWorkspace && (
          <DropdownMenuItem onSelect={() => go({ screen: 'settings' })}>
            <Settings aria-hidden="true" />
            Settings
          </DropdownMenuItem>
        )}
        {isClean && (
          <DropdownMenuItem onSelect={() => go({ clean: false, replace: true })}>
            <SlidersHorizontal aria-hidden="true" />
            Show preview controls
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => onlyInPrototype('Signing out')}>
          <LogOut aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <p className="type-caption px-2 py-1.5 text-muted-foreground">
          Prototype with sample data. Nothing is saved.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Notifications({ children, side = 'bottom' }: { children: ReactNode; side?: Side }) {
  const { workspace, minute, world, dispatch, go } = useApp();
  const entries = feedOf(workspace, minute)
    .filter(({ at }) => at > minute - 1440)
    .slice(0, 12);
  const unread = entries.filter(({ at }) => at > world.readUntil).length;
  return (
    <Popover>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side={side}
        align="end"
        aria-label="Notifications"
        className="w-[min(22rem,calc(100vw-1rem))] p-0"
      >
        <div className="flex h-11 items-center justify-between border-b pr-1.5 pl-4">
          <h2 className="type-h4">Notifications</h2>
          <Button
            variant="ghost"
            size="sm"
            disabled={unread === 0}
            onClick={() => dispatch({ type: 'read' })}
          >
            Mark all as read
          </Button>
        </div>
        <ul className="max-h-80 overflow-y-auto overscroll-contain p-1">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                disabled={!entry.incidentId}
                onClick={() => go({ screen: 'incidents', item: entry.incidentId })}
                className="type-small grid w-full grid-cols-[auto_1fr_auto] items-baseline gap-2 rounded-sm px-3 py-2 text-left enabled:hover:bg-accent"
              >
                <span
                  className={cn(
                    'size-1.5 -translate-y-0.5 rounded-full',
                    entry.at > world.readUntil ? 'bg-brand' : 'bg-transparent',
                  )}
                />
                <span>
                  {entry.at > world.readUntil && <span className="sr-only">Unread: </span>}
                  {entry.text}
                </span>
                <span className="type-caption text-muted-foreground tabular-nums">
                  {moment(entry.at)}
                </span>
              </button>
            </li>
          ))}
          {entries.length === 0 && (
            <li className="type-small px-3 py-6 text-muted-foreground">
              Nothing yet. Outages and changes of members appear here.
            </li>
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
export function useUnread(): number {
  const { workspace, minute, world } = useApp();
  return feedOf(workspace, minute).filter(({ at }) => at > world.readUntil).length;
}
/** The bell with its number, as the content of a button. */
export function BellIcon({ count }: { count: number }) {
  return (
    <span className="relative">
      <Bell aria-hidden="true" className="size-4" />
      {count > 0 && (
        <span className="absolute -top-2 left-2 min-w-4 rounded-full bg-primary px-1 text-center text-[0.625rem] leading-4 font-semibold text-primary-foreground tabular-nums">
          {count}
        </span>
      )}
    </span>
  );
}

/** Chooses somebody who may receive work. */
export function PersonMenu({
  value,
  label,
  none = 'Unassigned',
  onChange,
  children,
}: {
  value: string | undefined;
  label: string;
  none?: string;
  onChange: (id: string | undefined, name: string) => void;
  children: ReactNode;
}) {
  const { workspace, me } = useApp();
  const options = workspace.members
    .filter(({ role }) => canWork(role))
    .sort(
      (a, b) => Number(b.id === me.id) - Number(a.id === me.id) || a.name.localeCompare(b.name),
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel className="type-caption text-muted-foreground">
          {label}
        </DropdownMenuLabel>
        {[...options, undefined].map((member) => (
          <DropdownMenuItem
            key={member?.id ?? 'none'}
            onSelect={() => onChange(member?.id, member?.name ?? 'nobody')}
          >
            <Face person={member} className="size-5" />
            {member ? member.name : none}
            {member?.id === me.id && <span className="text-muted-foreground">You</span>}
            {value === member?.id && <Check aria-label="Selected" className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Moves a task. The task of an incident follows the incident, as the API will require. */
export function TaskStateMenu({ task, children }: { task: Task; children: ReactNode }) {
  const { change, go } = useApp();
  const isPrimary = task.kind === 'PRIMARY';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel className="type-caption text-muted-foreground">
          Move to
        </DropdownMenuLabel>
        {TASK_STATES.map(({ id, label }) => (
          <DropdownMenuItem
            key={id}
            disabled={task.state === id || (isPrimary && id !== 'IN_PROGRESS')}
            onSelect={() =>
              change({ type: 'move', taskId: task.id, state: id }, `Moved to ${label}`)
            }
          >
            <TaskIcon state={id} />
            {label}
            {task.state === id && <Check aria-label="Current" className="ml-auto" />}
          </DropdownMenuItem>
        ))}
        {isPrimary && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="items-start whitespace-normal"
              onSelect={() => go({ screen: 'incidents', item: task.incidentId })}
            >
              Resolving the incident finishes this task. Open the incident
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The roles that the current user may give to this member. */
export function RoleMenu({ member, children }: { member: Member; children: ReactNode }) {
  const { role, change } = useApp();
  const setRole = (next: Role) =>
    change(
      { type: 'set-role', personId: member.id, role: next },
      `${member.name} is now ${roleLabel(next)}`,
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {ROLES.filter(({ id }) => canManageRole(role, id)).map(({ id, label, can }) => (
          <DropdownMenuItem
            key={id}
            disabled={member.role === id}
            onSelect={() => setRole(id)}
            className="items-start"
          >
            <span className="flex-1">
              {label}
              <span className="type-caption block text-muted-foreground">{can}</span>
            </span>
            {member.role === id && <Check aria-label="Current" className="mt-0.5" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
export function useCanEditMember() {
  const { role, me } = useApp();
  return (member: Member) => member.id !== me.id && canManageRole(role, member.role);
}
export const workOf = (tasks: Task[], personId: string) =>
  tasks.filter(({ assigneeId, state }) => assigneeId === personId && state !== 'DONE');
