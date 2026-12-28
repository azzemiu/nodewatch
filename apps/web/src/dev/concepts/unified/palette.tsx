import {
  Bell,
  Boxes,
  Building2,
  CircleAlert,
  CircleUser,
  Clock,
  Inbox,
  LayoutDashboard,
  type LucideIcon,
  Moon,
  Plus,
  Rows3,
  Rows4,
  Search,
  Settings,
  SquareCheckBig,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useTheme } from '@/features/theme/theme-context';
import { cn } from '@/lib/utils';
import { type Screen, useApp, useMemory } from './app';
import { useDensity } from './density';
import { useDialog } from './dialogs';
import { KINDS, roleLabel, stageLabel, stageOf, TASK_STATES, type Target } from './model';
import { Face, HealthIcon, Kbd, KIND_ICON, TaskIcon } from './parts';
import { myRole } from './store';

interface Entry {
  id: string;
  group: string;
  label: string;
  hint?: string | undefined;
  /** Also found, for example an address. */
  more?: string;
  icon: ReactNode;
  keys?: string;
  target?: Target;
  run: () => void;
}

const PAGES: { screen: Screen; label: string; Icon: LucideIcon; keys?: string }[] = [
  { screen: 'inbox', label: 'For you', Icon: Inbox, keys: 'G Y' },
  { screen: 'overview', label: 'Overview', Icon: LayoutDashboard, keys: 'G O' },
  { screen: 'incidents', label: 'Incidents', Icon: CircleAlert, keys: 'G I' },
  { screen: 'assets', label: 'Assets', Icon: Boxes, keys: 'G A' },
  { screen: 'tasks', label: 'Tasks', Icon: SquareCheckBig, keys: 'G T' },
  { screen: 'members', label: 'Members', Icon: Users, keys: 'G M' },
  { screen: 'notifications', label: 'Notifications', Icon: Bell, keys: 'G N' },
  { screen: 'settings', label: 'Workspace settings', Icon: Settings, keys: 'G S' },
  { screen: 'account', label: 'Your account', Icon: CircleUser },
  { screen: 'workspaces', label: 'Manage workspaces', Icon: Building2 },
];
/** Groups that are useful before somebody types. */
const FIRST = ['Recent', 'Actions', 'Pages'];
const MOST = 6;

function useEntries(): Entry[] {
  const app = useApp();
  const show = useDialog();
  const { preference, setPreference } = useTheme();
  const { density, setDensity } = useDensity();
  const { workspace, workspaces, go, may, conditionOf, assetOf } = app;
  return useMemo(() => {
    const icon = (Icon: LucideIcon) => (
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    );
    const open = (target: Target) => ({ target, run: () => app.openTarget(target) });
    // What is visible, which can also follow the system.
    const isDark = document.documentElement.classList.contains('dark');
    return [
      ...(may('tasks:write')
        ? [
            {
              id: 'new-task',
              group: 'Actions',
              label: 'Create task',
              keys: 'C',
              icon: icon(Plus),
              run: () => show({ type: 'task' }),
            },
          ]
        : []),
      ...(may('assets:manage')
        ? [
            {
              id: 'new-asset',
              group: 'Actions',
              label: 'Add asset',
              icon: icon(Plus),
              run: () => show({ type: 'asset' }),
            },
          ]
        : []),
      ...(may('members:manage')
        ? [
            {
              id: 'invite',
              group: 'Actions',
              label: 'Invite member',
              icon: icon(UserPlus),
              run: () => show({ type: 'invite' }),
            },
          ]
        : []),
      {
        id: 'theme',
        group: 'Actions',
        label: isDark ? 'Use the light theme' : 'Use the dark theme',
        icon: icon(isDark ? Sun : Moon),
        run: () => setPreference(isDark ? 'light' : 'dark'),
      },
      {
        id: 'density',
        group: 'Actions',
        label: density === 'compact' ? 'Use the comfortable density' : 'Use the compact density',
        icon: icon(density === 'compact' ? Rows3 : Rows4),
        run: () => setDensity(density === 'compact' ? 'comfortable' : 'compact'),
      },
      ...PAGES.map(({ screen, label, Icon, keys }) => ({
        id: screen,
        group: 'Pages',
        label,
        icon: icon(Icon),
        ...(keys && { keys }),
        run: () => go({ screen }),
      })),
      ...workspace.incidents
        .filter((incident) => stageOf(incident) !== 'RESOLVED')
        .map((incident) => {
          const asset = assetOf(incident.assetId);
          return {
            id: incident.id,
            group: 'Incidents',
            label: asset?.name ?? incident.id,
            hint: `${incident.problem}, ${stageLabel(stageOf(incident)).toLowerCase()}`,
            more: incident.id,
            icon: icon(CircleAlert),
            ...open({ screen: 'incidents', item: incident.id }),
          };
        }),
      ...workspace.assets.map((asset) => {
        const { health, finding } = conditionOf(asset);
        return {
          id: asset.id,
          group: asset.kind === 'SERVICE' ? 'Services' : 'Other assets',
          label: asset.name,
          hint: health === 'NONE' ? KINDS[asset.kind].one : finding,
          more: asset.address,
          icon: health === 'NONE' ? icon(KIND_ICON[asset.kind]) : <HealthIcon health={health} />,
          ...open({ screen: 'assets', item: asset.id }),
        };
      }),
      ...workspace.tasks.map((task) => ({
        id: task.id,
        group: 'Tasks',
        label: task.title,
        hint: TASK_STATES.find(({ id }) => id === task.state)!.label,
        more: task.id,
        icon: <TaskIcon state={task.state} />,
        ...open({ screen: 'tasks', item: task.id }),
      })),
      ...workspace.members.map((member) => ({
        id: member.id,
        group: 'Members',
        label: member.name,
        hint: roleLabel(member.role),
        icon: <Face person={member} className="-mx-0.5 size-5" />,
        ...open({ screen: 'members', item: member.id }),
      })),
      ...workspaces.map((entry) => ({
        id: entry.id,
        group: 'Workspaces',
        label: entry.name,
        hint: entry.id === workspace.id ? 'Open now' : roleLabel(myRole(entry)),
        icon: icon(Building2),
        run: () => go({ ws: entry.id, screen: 'overview' }),
      })),
    ];
    // The other values of the application follow from these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, workspaces, app.now, app.role, preference, density, go]);
}

export function Palette({
  isOpen,
  onClose,
  onClosed,
}: {
  isOpen: boolean;
  onClose: () => void;
  onClosed: () => void;
}) {
  return (
    <Dialog open={isOpen} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        onCloseAutoFocus={onClosed}
        showCloseButton={false}
        // No animation, because it opens many times a day and mostly with the keyboard.
        className="nw-palette flex max-h-[min(30rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-160"
      >
        <DialogTitle className="sr-only">Search and commands</DialogTitle>
        <DialogDescription className="sr-only">
          Type to search. Choose with the arrow keys and Enter.
        </DialogDescription>
        <Content onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function Marked({ text, search }: { text: string; search: string }) {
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

function Content({ onClose }: { onClose: () => void }) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const entries = useEntries();
  const [recent, setRecent] = useMemory<string[]>('recent', []);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  // Not deferred, or a quick Enter would run an entry of the old list.
  const search = text.trim().toLowerCase();

  const groups = useMemo(() => {
    const result = new Map<string, Entry[]>();
    const add = (group: string, entry: Entry) => {
      const items = result.get(group);
      if (items) items.push(entry);
      else result.set(group, [entry]);
    };
    if (!search) {
      for (const item of recent) {
        const entry = entries.find((other) => other.id === item);
        if (entry) add('Recent', entry);
      }
      for (const entry of entries) if (FIRST.includes(entry.group)) add(entry.group, entry);
      return [...result];
    }
    const words = search.split(/\s+/);
    for (const entry of entries) {
      const all = `${entry.label} ${entry.more ?? ''}`.toLowerCase();
      if (words.every((word) => all.includes(word))) add(entry.group, entry);
    }
    // The start of a name counts more than its middle.
    for (const items of result.values()) {
      items.sort(
        (a, b) =>
          Number(b.label.toLowerCase().startsWith(search)) -
          Number(a.label.toLowerCase().startsWith(search)),
      );
    }
    return [...result];
  }, [entries, recent, search]);
  const shown = groups.flatMap(([, items]) => (search ? items.slice(0, MOST) : items));

  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active, search]);
  const run = (entry: Entry | undefined) => {
    if (!entry) return;
    if (entry.target)
      setRecent([entry.id, ...recent.filter((item) => item !== entry.id)].slice(0, 5));
    onClose();
    entry.run();
  };
  let index = -1;
  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-3 border-b px-4">
        <Search aria-hidden="true" className="size-4 text-muted-foreground" />
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={shown[active] && `${id}-${active}`}
          aria-label="Search and commands"
          placeholder="Search assets, incidents, tasks, people or pages"
          value={text}
          onChange={({ target }) => {
            setText(target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (by) {
              event.preventDefault();
              setActive((active + by + shown.length) % Math.max(shown.length, 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(shown[active]);
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <Kbd>Esc</Kbd>
      </div>
      <div
        ref={list}
        id={id}
        role="listbox"
        aria-label="Results"
        className="min-h-0 flex-1 scroll-py-8 overflow-y-auto overscroll-contain px-2 pb-2"
      >
        {groups.map(([group, items]) => (
          <div key={group} role="group" aria-label={group}>
            <p
              aria-hidden="true"
              className="nw-label sticky top-0 z-10 flex items-center gap-1.5 bg-popover px-2 pt-3 pb-1 text-muted-foreground"
            >
              {group === 'Recent' && <Clock className="size-3" />}
              {group}
              {search && items.length > MOST && (
                <span className="tabular-nums">
                  {MOST} of {items.length}
                </span>
              )}
            </p>
            {(search ? items.slice(0, MOST) : items).map((entry) => {
              const place = ++index;
              return (
                <div
                  key={entry.id}
                  id={`${id}-${place}`}
                  role="option"
                  aria-selected={place === active}
                  onPointerMove={() => setActive(place)}
                  onClick={() => run(entry)}
                  className={cn(
                    'type-small flex h-9 cursor-pointer items-center gap-3 rounded-md px-2 pointer-coarse:h-11',
                    place === active && 'bg-accent text-accent-foreground',
                  )}
                >
                  {entry.icon}
                  <span className="truncate">
                    <Marked text={entry.label} search={search} />
                  </span>
                  {entry.hint && (
                    <span className="type-caption ml-auto shrink-0 text-muted-foreground max-sm:max-w-32 max-sm:truncate">
                      {entry.hint}
                    </span>
                  )}
                  {entry.keys && (
                    <span className="ml-auto flex gap-1">
                      {entry.keys.split(' ').map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {shown.length === 0 && (
          <p role="status" className="type-small px-2 py-6 text-muted-foreground">
            Nothing matches “{text}”. Try a name, an address or a number such as INC-120.
          </p>
        )}
      </div>
    </>
  );
}
