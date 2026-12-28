import {
  Box,
  CircleAlert,
  CornerDownLeft,
  LayoutDashboard,
  type LucideIcon,
  Moon,
  Plus,
  Search,
  Settings,
  SquareCheck,
  Sun,
  UserPlus,
  Users,
  Workflow,
} from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTheme } from '@/features/theme/theme-context';
import { cn } from '@/lib/utils';
import { useDialog } from './dialogs';
import {
  HEALTH_LABEL,
  headline,
  healthAt,
  KINDS,
  phaseOf,
  PHASE_LABEL,
  roleLabel,
  TASK_STATES,
} from './model';
import { Key } from './parts';
import { useApp } from './use-app';

interface Entry {
  id: string;
  group: string;
  label: string;
  hint?: string;
  Icon: LucideIcon;
  run: () => void;
}

/** Without an animation, because people open it many times a day. */
export function Palette({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-overlay bg-overlay" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="palette fixed top-[12dvh] left-1/2 z-overlay flex max-h-[70dvh] w-[min(38rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg max-sm:top-3"
        >
          <DialogPrimitive.Title className="sr-only">Search and commands</DialogPrimitive.Title>
          <PaletteContent onClose={onClose} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function useEntries(): Entry[] {
  const { workspace, workspaces, minute, go, canManage, canWork, hasWorkspace, screen } = useApp();
  const show = useDialog();
  const { setPreference } = useTheme();
  const isDark = document.documentElement.classList.contains('dark');
  const page = (
    screenName: Parameters<typeof go>[0]['screen'],
    label: string,
    Icon: LucideIcon,
  ) => ({
    id: `page-${label}`,
    group: 'Go to',
    label,
    Icon,
    run: () => go({ ...(screenName && { screen: screenName }) }),
  });
  return [
    ...(hasWorkspace
      ? [
          page('overview', 'Overview', LayoutDashboard),
          page('assets', 'Assets', Box),
          page('incidents', 'Incidents', CircleAlert),
          page('tasks', 'Tasks', SquareCheck),
          page('members', 'Members', Users),
          page('settings', 'Settings', Settings),
        ]
      : []),
    ...(canWork && hasWorkspace
      ? [
          {
            id: 'new-task',
            group: 'Do',
            label: 'New task',
            Icon: Plus,
            run: () => show({ type: 'task' }),
          },
        ]
      : []),
    ...(canManage
      ? [
          {
            id: 'new-asset',
            group: 'Do',
            label: 'Add an asset',
            Icon: Plus,
            run: () => show({ type: 'asset' }),
          },
          {
            id: 'invite',
            group: 'Do',
            label: 'Invite somebody',
            Icon: UserPlus,
            run: () => show({ type: 'invite' }),
          },
        ]
      : []),
    {
      id: 'theme',
      group: 'Do',
      label: isDark ? 'Use the light theme' : 'Use the dark theme',
      Icon: isDark ? Sun : Moon,
      run: () => setPreference(isDark ? 'light' : 'dark'),
    },
    {
      id: 'new-workspace',
      group: 'Do',
      label: 'Create a workspace',
      Icon: Plus,
      run: () => go({ screen: 'new-workspace' }),
    },
    ...workspace.incidents
      .map((incident) => ({
        incident,
        asset: workspace.assets.find(({ id }) => id === incident.assetId),
      }))
      .filter(({ incident, asset }) => asset && phaseOf(incident, asset, minute) !== 'resolved')
      .map(({ incident, asset }) => ({
        id: incident.id,
        group: 'Active incidents',
        label: asset!.name,
        hint: PHASE_LABEL[phaseOf(incident, asset!, minute)],
        Icon: CircleAlert,
        run: () => go({ screen: 'incidents', item: incident.id }),
      })),
    ...workspace.assets.map((asset) => ({
      id: asset.id,
      group: 'Assets',
      label: asset.name,
      hint: `${KINDS[asset.kind].one}, ${HEALTH_LABEL[healthAt(asset, minute)].toLowerCase()}`,
      Icon: Box,
      run: () => go({ screen: 'assets', item: asset.id }),
    })),
    ...workspace.tasks.map((task) => ({
      id: task.id,
      group: 'Tasks',
      label: task.title,
      hint: TASK_STATES.find(({ id }) => id === task.state)?.label ?? '',
      Icon: SquareCheck,
      run: () => go({ screen: 'tasks', item: task.id }),
    })),
    ...workspace.members.map((member) => ({
      id: member.id,
      group: 'Members',
      label: member.name,
      hint: roleLabel(member.role),
      Icon: Users,
      run: () => go({ screen: 'members', item: member.id }),
    })),
    ...workspaces
      .filter(({ id }) => id !== workspace.id)
      .map((entry) => ({
        id: `ws-${entry.id}`,
        group: 'Switch workspace',
        label: entry.name,
        hint: headline(entry, minute),
        Icon: Workflow,
        run: () => go({ screen: screen === 'new-workspace' ? 'overview' : screen, ws: entry.id }),
      })),
  ];
}

const ALWAYS = new Set(['Go to', 'Do', 'Active incidents', 'Switch workspace']);

/** Shows where the search matches. */
function Marked({ text, search }: { text: string; search: string }): ReactNode {
  const at = search ? text.toLowerCase().indexOf(search) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-semibold text-brand">
        {text.slice(at, at + search.length)}
      </mark>
      {text.slice(at + search.length)}
    </>
  );
}

function PaletteContent({ onClose }: { onClose: () => void }) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const search = text.trim().toLowerCase();
  const entries = useEntries().filter(({ label, group }) =>
    search ? label.toLowerCase().includes(search) : ALWAYS.has(group),
  );
  const groups = [...new Set(entries.map(({ group }) => group))];
  const ordered = groups.flatMap((group) => entries.filter((entry) => entry.group === group));

  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active, search]);
  const run = (entry: Entry | undefined) => {
    if (!entry) return;
    onClose();
    entry.run();
  };
  return (
    <>
      <div className="flex h-13 shrink-0 items-center gap-3 border-b px-4">
        <Search aria-hidden="true" className="size-4 text-muted-foreground" />
        <input
          // The dialog moves the focus here.
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={ordered[active] && `${id}-${active}`}
          aria-label="Search and commands"
          placeholder="Search assets, tasks, people or commands"
          value={text}
          onChange={({ target }) => {
            setText(target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (by) {
              event.preventDefault();
              setActive((active + by + ordered.length) % Math.max(ordered.length, 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(ordered[active]);
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <Key>Esc</Key>
      </div>
      <div
        ref={list}
        id={id}
        role="listbox"
        aria-label="Results"
        className="min-h-0 flex-1 scroll-py-2 overflow-y-auto overscroll-contain p-2"
      >
        {groups.map((group) => (
          <div key={group} role="group" aria-label={group} className="pb-2">
            <p aria-hidden="true" className="type-caption px-2 py-1.5 text-muted-foreground">
              {group}
            </p>
            {entries
              .filter((entry) => entry.group === group)
              .map((entry) => {
                const index = ordered.indexOf(entry);
                const { label, hint, Icon } = entry;
                return (
                  <div
                    key={entry.id}
                    id={`${id}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    onPointerMove={() => setActive(index)}
                    onClick={() => run(entry)}
                    className={cn(
                      'type-small flex h-9 cursor-pointer items-center gap-3 rounded-md px-2 pointer-coarse:h-11',
                      index === active && 'bg-accent text-accent-foreground',
                    )}
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">
                      <Marked text={label} search={search} />
                    </span>
                    {hint && (
                      <span className="type-caption ml-auto shrink-0 text-muted-foreground max-sm:max-w-32 max-sm:truncate">
                        {hint}
                      </span>
                    )}
                    {index === active && !hint && (
                      <CornerDownLeft
                        aria-hidden="true"
                        className="ml-auto size-3.5 text-muted-foreground"
                      />
                    )}
                  </div>
                );
              })}
          </div>
        ))}
        {ordered.length === 0 && (
          <p className="type-small px-2 py-6 text-muted-foreground">
            Nothing matches “{text}”. Try the name of a service, a person or a page.
          </p>
        )}
      </div>
    </>
  );
}
