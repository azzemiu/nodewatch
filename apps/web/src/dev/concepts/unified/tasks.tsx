import {
  CalendarDays,
  ChevronsLeft,
  ChevronsRight,
  CircleAlert,
  Ellipsis,
  List,
  Plus,
  SquareKanban,
} from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { Board } from '../shared/board';
import { useShortcuts } from '../shared/use-app';
import { useMedia } from '../shared/use-media';
import { type AppState, useApp, useMemory } from './app';
import { useDialog } from './dialogs';
import { type Column, DataGrid, type Sorting } from './list';
import {
  DAY,
  dayText,
  dueInText,
  dueText,
  isLate,
  plural,
  PRIORITIES,
  PRIORITY,
  type Task,
  TASK_KIND,
  TASK_STATES,
  type TaskState,
  weekday,
} from './model';
import {
  Empty,
  Face,
  Filters,
  Pick,
  PriorityIcon,
  SearchField,
  Segmented,
  TaskIcon,
  Who,
} from './parts';
import { TaskRecord } from './records';
import { PageHeader, Panel } from './shell';

const VIEWS = [
  { id: 'board', label: 'Board', Icon: SquareKanban },
  { id: 'list', label: 'List', Icon: List },
  { id: 'week', label: 'Week', Icon: CalendarDays },
] as const;
const WHO = [
  { id: 'all', label: 'Everyone' },
  { id: 'mine', label: 'Mine' },
  { id: 'nobody', label: 'Nobody' },
] as const;
const LEVELS = [
  { id: 'all', label: 'Priority' },
  ...PRIORITIES.map((id) => ({ id, label: PRIORITY[id] })),
];
const KIND = [
  { id: 'all', label: 'Kind' },
  { id: 'incident', label: 'From incidents' },
  { id: 'PLANNED', label: 'Planned' },
  { id: 'late', label: 'Late' },
];
const GROUPS = [
  { id: 'status', label: 'By status' },
  { id: 'assignee', label: 'By assignee' },
  { id: 'due', label: 'By date' },
  { id: 'asset', label: 'By asset' },
] as const;

/** Late first, then by priority and date. Finished ones start with the latest. */
const byUrgency = (a: Task, b: Task) =>
  Number(isLate(b)) - Number(isLate(a)) ||
  PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) ||
  (a.dueIn ?? 999) - (b.dueIn ?? 999);
const byEnd = (a: Task, b: Task) => (b.completed?.at ?? 0) - (a.completed?.at ?? 0);

export function TasksPage() {
  const app = useApp();
  const { workspace, view = 'board', group, go, item, me, may, assetOf, personOf, change } = app;
  const show = useDialog();
  const [search, setSearch] = useMemory('tasks.search', '');
  const [who, setWho] = useMemory<(typeof WHO)[number]['id']>('tasks.who', 'all');
  const [level, setLevel] = useMemory('tasks.level', 'all');
  const [kind, setKind] = useMemory('tasks.kind', 'all');
  const [sorting, setSorting] = useMemory<Sorting>('tasks.sorting', {
    id: 'urgency',
    isDown: false,
  });
  const text = search.trim().toLowerCase();
  const { tasks } = workspace;

  const found = useMemo(
    () =>
      tasks.filter((task) => {
        if (who === 'mine' && task.assigneeId !== me) return false;
        if (who === 'nobody' && task.assigneeId) return false;
        if (level !== 'all' && task.priority !== level) return false;
        if (kind === 'incident' && task.kind === 'PLANNED') return false;
        if (kind === 'PLANNED' && task.kind !== 'PLANNED') return false;
        if (kind === 'late' && !isLate(task)) return false;
        return (
          !text ||
          `${task.id} ${task.title} ${task.labels.join(' ')} ${assetOf(task.assetId)?.name ?? ''}`
            .toLowerCase()
            .includes(text)
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspace, who, level, kind, text, me],
  );
  const open = tasks.filter(({ state }) => state !== 'DONE');
  const late = open.filter(isLate).length;
  const current = tasks.find(({ id }) => id === item);
  const by = GROUPS.find(({ id }) => id === group)?.id ?? 'status';
  useShortcuts({
    e: () => {
      if (current && current.kind !== 'PRIMARY' && current.state !== 'DONE' && may('tasks:write')) {
        change({ type: 'move-task', id: current.id, to: 'DONE' }, 'Task done');
      }
    },
    a: () => {
      if (current && current.state !== 'DONE' && may('tasks:write')) {
        change(
          { type: 'edit-task', id: current.id, next: { assigneeId: me }, what: 'assignee' },
          'Assigned to you',
        );
      }
    },
  });
  const columns = useMemo(
    (): Column<Task>[] => [
      {
        id: 'title',
        label: 'Task',
        className: 'min-w-0 flex-[3]',
        sort: (a, b) => a.title.localeCompare(b.title),
        render: (task) => (
          <button
            type="button"
            onClick={() => go({ item: task.id })}
            className="flex min-w-0 items-center gap-2.5 rounded-sm text-left pointer-coarse:min-h-11"
          >
            <TaskIcon state={task.state} />
            <span className="min-w-0">
              <span
                className={cn(
                  'block truncate font-medium',
                  task.state === 'DONE' && 'font-normal text-muted-foreground',
                )}
              >
                {task.title}
              </span>
              <span className="type-caption block truncate text-muted-foreground @3xl:hidden">
                {personOf(task.assigneeId)?.name ?? 'Nobody'}, {dueInText(task.dueIn)}
              </span>
            </span>
          </button>
        ),
      },
      {
        id: 'id',
        label: 'Number',
        className: 'hidden w-20 text-muted-foreground tabular-nums @4xl:flex',
        sort: (a, b) => a.createdAt - b.createdAt,
        render: ({ id }) => id,
      },
      {
        id: 'urgency',
        label: 'Priority',
        className: 'w-10 @xl:w-26',
        sort: byUrgency,
        render: ({ priority }) => (
          <span className="flex items-center gap-2">
            <PriorityIcon priority={priority} />
            <span aria-hidden="true" className="hidden @xl:inline">
              {PRIORITY[priority]}
            </span>
          </span>
        ),
      },
      {
        id: 'assignee',
        label: 'Assignee',
        className: 'hidden min-w-0 flex-[1.4] @3xl:flex',
        sort: (a, b) =>
          (personOf(a.assigneeId)?.name ?? '').localeCompare(personOf(b.assigneeId)?.name ?? ''),
        render: (task) => <Who person={personOf(task.assigneeId)} />,
      },
      {
        id: 'asset',
        label: 'Asset',
        className: 'hidden min-w-0 flex-[1.4] text-muted-foreground @5xl:flex',
        sort: (a, b) =>
          (assetOf(a.assetId)?.name ?? '').localeCompare(assetOf(b.assetId)?.name ?? ''),
        render: (task) => <span className="truncate">{assetOf(task.assetId)?.name ?? '–'}</span>,
      },
      {
        id: 'due',
        label: 'Due',
        className: 'hidden w-28 tabular-nums @3xl:flex',
        sort: (a, b) => (a.dueIn ?? 999) - (b.dueIn ?? 999),
        render: (task) => <Due task={task} />,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspace, go],
  );
  const hasFilter = Boolean(text) || who !== 'all' || level !== 'all' || kind !== 'all';
  const nothing = (
    <Empty
      title={hasFilter ? 'Nothing matches' : 'No tasks yet'}
      action={
        hasFilter ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearch('');
              setWho('all');
              setLevel('all');
              setKind('all');
            }}
          >
            Clear the filters
          </Button>
        ) : (
          may('tasks:write') && <Button onClick={() => show({ type: 'task' })}>Create task</Button>
        )
      }
    >
      {hasFilter
        ? 'Another filter may hide what you look for.'
        : 'Plan maintenance here. Every incident also adds one task for the person who responds.'}
    </Empty>
  );
  return (
    <>
      <PageHeader
        title="Tasks"
        text={`${open.length} open${late > 0 ? `, ${late} late` : ''}`}
        views={
          <Segmented
            label="View"
            value={VIEWS.find(({ id }) => id === view)?.id ?? 'board'}
            options={VIEWS}
            onChange={(id) => go({ view: id === 'board' ? undefined : id, item })}
          />
        }
        actions={
          may('tasks:write') && (
            <Button size="sm" onClick={() => show({ type: 'task' })}>
              <Plus aria-hidden="true" />
              Create task
            </Button>
          )
        }
      >
        {tasks.length > 0 && (
          <>
            <SearchField label="Search tasks" value={search} onChange={setSearch} />
            <Segmented label="Assigned to" value={who} options={WHO} onChange={setWho} />
            {view === 'list' && (
              <Pick
                label="Group"
                value={by}
                options={GROUPS}
                onChange={(id) => go({ group: id === 'status' ? undefined : id, replace: true })}
                isFilter={false}
              />
            )}
            <Filters
              filters={[
                { label: 'Priority', value: level, options: LEVELS, onChange: setLevel },
                { label: 'Kind', value: kind, options: KIND, onChange: setKind },
              ]}
            />
          </>
        )}
      </PageHeader>
      <div className="flex min-h-0 flex-1">
        {found.length === 0 && (hasFilter || view !== 'board') ? (
          <div className="min-w-0 flex-1">{nothing}</div>
        ) : view === 'list' ? (
          <DataGrid
            label="Tasks"
            columns={columns}
            rows={found}
            groups={groupsOf(found, by, app)}
            selected={current?.id}
            onOpen={(task) => go({ item: task.id, replace: item !== undefined })}
            sorting={sorting}
            onSort={setSorting}
            empty={nothing}
          />
        ) : view === 'week' ? (
          <Week tasks={found} />
        ) : (
          <Kanban tasks={found} />
        )}
        <Panel title={current?.title} onClose={() => go({ item: undefined, replace: true })}>
          {current && <TaskRecord task={current} />}
        </Panel>
      </div>
    </>
  );
}

function groupsOf(tasks: Task[], by: (typeof GROUPS)[number]['id'], app: AppState) {
  const name = (task: Task) => {
    if (by === 'status') return TASK_STATES.find(({ id }) => id === task.state)!.label;
    if (task.state === 'DONE') return 'Done';
    if (by === 'assignee') return app.personOf(task.assigneeId)?.name ?? 'Nobody';
    if (by === 'asset') return app.assetOf(task.assetId)?.name ?? 'No asset';
    const due = task.dueIn;
    if (due === undefined) return 'No date';
    return due < 0 ? 'Late' : due === 0 ? 'Today' : due <= 7 ? 'Next 7 days' : 'Later';
  };
  const order = {
    status: ['To do', 'In progress'],
    assignee: ['Nobody'],
    asset: ['No asset'],
    due: ['Late', 'Today', 'Next 7 days', 'Later', 'No date'],
  }[by];
  const map = new Map<string, Task[]>();
  for (const task of tasks) {
    const rows = map.get(name(task));
    if (rows) rows.push(task);
    else map.set(name(task), [task]);
  }
  const place = (label: string) =>
    label === 'Done' ? 99 : order.includes(label) ? order.indexOf(label) : 50;
  return [...map]
    .map(([label, rows]) => ({ label, rows }))
    .sort((a, b) => place(a.label) - place(b.label) || a.label.localeCompare(b.label));
}

function Due({ task }: { task: Task }) {
  if (task.state === 'DONE') return <span className="text-muted-foreground">Done</span>;
  return (
    <span
      className={cn(
        'whitespace-nowrap',
        isLate(task)
          ? 'font-medium text-status-critical-foreground'
          : task.dueIn === 0
            ? 'font-medium'
            : 'text-muted-foreground',
      )}
    >
      {dueText(task.dueIn)}
    </span>
  );
}

/**
 * The title, the place, the person and the date. Numbers, labels and comments are in the record.
 * A priority appears when it changes the order of work, so that it still means something.
 */
function Card({ task, isSmall = false }: { task: Task; isSmall?: boolean }) {
  const { go, item, assetOf, personOf, may } = useApp();
  const asset = assetOf(task.assetId);
  const person = personOf(task.assigneeId);
  const isDone = task.state === 'DONE';
  const isRaised = !isDone && (task.priority === 'URGENT' || task.priority === 'HIGH');
  const hasDate = !isDone && task.dueIn !== undefined && !isSmall;
  const hasKind = !isDone && task.kind !== 'PLANNED';
  const hasFacts = hasDate || hasKind || isRaised;
  const face = (
    <span className="ml-auto shrink-0">
      <Face person={person} />
      <span className="sr-only">{person?.name ?? 'Nobody'}</span>
    </span>
  );
  return (
    <article
      data-current={item === task.id ? '' : undefined}
      className="nw-card group/card relative"
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => go({ item: task.id, replace: item !== undefined })}
          className={cn(
            'type-small line-clamp-3 min-w-0 flex-1 text-left font-medium break-words after:absolute after:inset-0 after:rounded-lg',
            isDone && 'font-normal text-muted-foreground',
          )}
        >
          {task.title}
        </button>
        {may('tasks:write') && <MoveMenu task={task} />}
        {!hasFacts && face}
      </div>
      {asset && !task.title.includes(asset.name) && (
        <p className="type-caption mt-0.5 truncate text-muted-foreground">{asset.name}</p>
      )}
      {hasFacts && (
        <div className="type-caption mt-2 flex min-h-6 items-center gap-3 text-muted-foreground">
          {hasKind && (
            <span className="flex items-center gap-1.5">
              {task.kind === 'PRIMARY' && <CircleAlert aria-hidden="true" className="size-3.5" />}
              {TASK_KIND[task.kind]}
            </span>
          )}
          {isRaised && (
            <span className="flex items-center gap-1.5">
              <PriorityIcon priority={task.priority} className="size-3.5" />
              {!isSmall && <span aria-hidden="true">{PRIORITY[task.priority]}</span>}
            </span>
          )}
          {hasDate && <Due task={task} />}
          {face}
        </div>
      )}
    </article>
  );
}

/** Everything that dragging does, for keyboards and touch screens. */
function MoveMenu({ task }: { task: Task }) {
  const { change, view, me } = useApp();
  const isPrimary = task.kind === 'PRIMARY';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${task.title}`}
          className="absolute top-1.5 right-1.5 z-10 inline-flex size-7 shrink-0 items-center justify-center rounded-sm text-muted-foreground opacity-0 group-hover/card:opacity-100 hover:bg-accent focus-visible:opacity-100 data-[state=open]:opacity-100 bg-card pointer-coarse:static pointer-coarse:-my-2 pointer-coarse:-mr-2 pointer-coarse:size-11 pointer-coarse:opacity-100"
        >
          <Ellipsis aria-hidden="true" className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {isPrimary ? (
          <DropdownMenuLabel className="type-caption font-normal text-muted-foreground">
            It ends when its incident is resolved.
          </DropdownMenuLabel>
        ) : (
          <>
            <DropdownMenuLabel className="type-caption text-muted-foreground">
              Move to
            </DropdownMenuLabel>
            {TASK_STATES.filter(({ id }) => id !== task.state).map(({ id, label }) => (
              <DropdownMenuItem
                key={id}
                onSelect={() => change({ type: 'move-task', id: task.id, to: id }, 'Task moved')}
              >
                <TaskIcon state={id} />
                {label}
              </DropdownMenuItem>
            ))}
          </>
        )}
        {view === 'week' && (
          <>
            <DropdownMenuSeparator />
            {[0, 1, 7].map((due) => (
              <DropdownMenuItem
                key={due}
                onSelect={() =>
                  change(
                    { type: 'edit-task', id: task.id, next: { dueIn: due }, what: 'date' },
                    'Date changed',
                  )
                }
              >
                Due {due === 7 ? 'in a week' : dueInText(due)}
              </DropdownMenuItem>
            ))}
          </>
        )}
        {task.assigneeId !== me && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() =>
                change(
                  { type: 'edit-task', id: task.id, next: { assigneeId: me }, what: 'assignee' },
                  'Assigned to you',
                )
              }
            >
              Assign to me
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const PAGE = 30;
const TOOL =
  'inline-flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:size-11';
function Kanban({ tasks }: { tasks: Task[] }) {
  const { may, change } = useApp();
  const [adding, setAdding] = useState<TaskState>();
  const [counts, setCounts] = useState<Partial<Record<TaskState, number>>>({});
  const [tab, setTab] = useMemory<TaskState>('tasks.column', 'TODO');
  const [kept, setFolded] = useMemory<TaskState[]>('tasks.folded', []);
  // Phones show one column at a time, and folding it would leave nothing.
  const folded = useMedia('(min-width: 48rem)') ? kept : [];
  const works = may('tasks:write');
  const lists = useMemo(
    () =>
      TASK_STATES.map(({ id, label }) => ({
        id,
        label,
        items: tasks.filter(({ state }) => state === id).sort(id === 'DONE' ? byEnd : byUrgency),
      })),
    [tasks],
  );
  return (
    <div className="@container/board flex min-w-0 flex-1 flex-col">
      {/* Phones show one column at a time, because three would hide each other. */}
      <Segmented
        label="Column"
        value={tab}
        onChange={setTab}
        options={lists.map(({ id, label, items }) => ({ id, label: `${label} ${items.length}` }))}
        className="mx-4 mt-3 @2xl/board:hidden [&>button]:flex-1 [&>button]:justify-center"
      />
      <div
        className="nw-board min-h-0 flex-1"
        style={{
          gridTemplateColumns: TASK_STATES.map(({ id }) =>
            folded.includes(id) ? '3rem' : 'var(--column)',
          ).join(' '),
        }}
      >
        <Board
          isFloating
          columnClassName="nw-column"
          canDrag={(task) => works && task.kind !== 'PRIMARY'}
          onMove={(task, to) => {
            if (to !== task.state) {
              change({ type: 'move-task', id: task.id, to: to as TaskState }, 'Task moved');
            }
          }}
          renderItem={(task) => <Card task={task} />}
          empty="Nothing here"
          columns={lists.map(({ id, label, items }) => {
            const most = counts[id] ?? (id === 'DONE' ? 12 : PAGE);
            return {
              id,
              label,
              items: items.slice(0, most),
              className: cn(
                tab !== id && 'nw-column-other',
                folded.includes(id) && 'nw-column-folded',
              ),
              header: folded.includes(id) ? (
                <button
                  type="button"
                  aria-label={`Unfold ${label}, ${plural(items.length, 'task')}`}
                  title="Unfold this column"
                  onClick={() => setFolded(folded.filter((entry) => entry !== id))}
                  className="flex h-full w-full flex-col items-center gap-3 rounded-t-xl py-3.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <ChevronsRight aria-hidden="true" className="size-4 shrink-0" />
                  <span className="type-small font-semibold text-foreground [writing-mode:vertical-rl]">
                    {label}
                  </span>
                  <span className="type-small tabular-nums">{items.length}</span>
                </button>
              ) : (
                <div className="nw-column-header">
                  <div className="flex h-8 items-center gap-1">
                    <h2 className="type-small mr-auto font-semibold">
                      {label}
                      <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                        {items.length}
                      </span>
                    </h2>
                    {items.length > most && (
                      <button
                        type="button"
                        className="type-caption mr-1 rounded-sm text-muted-foreground hover:text-foreground hover:underline pointer-coarse:py-2"
                        onClick={() => setCounts({ ...counts, [id]: most + PAGE })}
                      >
                        Show more
                      </button>
                    )}
                    {works && (
                      <button
                        type="button"
                        aria-label={`Add a task to ${label}`}
                        title="Add a task"
                        onClick={() => setAdding(adding === id ? undefined : id)}
                        className={TOOL}
                      >
                        <Plus aria-hidden="true" className="size-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Fold ${label}`}
                      title="Fold this column"
                      onClick={() => setFolded([...folded, id])}
                      className={cn(TOOL, 'hidden @2xl/board:inline-flex')}
                    >
                      <ChevronsLeft aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                  {adding === id && <QuickAdd state={id} onDone={() => setAdding(undefined)} />}
                </div>
              ),
            };
          })}
        />
      </div>
    </div>
  );
}

/** Stays open after Enter, because tasks often come in groups. */
function QuickAdd({
  state,
  dueIn,
  onDone,
}: {
  state: TaskState;
  dueIn?: number;
  onDone: () => void;
}) {
  const { change } = useApp();
  const [title, setTitle] = useState('');
  return (
    <form
      className="mb-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim()) return;
        change({ type: 'add-task', task: { title: title.trim(), state, dueIn } }, 'Task created');
        setTitle('');
      }}
    >
      <input
        autoFocus
        aria-label="Title of the new task"
        placeholder="What has to be done? Enter to add"
        value={title}
        onChange={({ target }) => setTitle(target.value)}
        onBlur={() => {
          if (!title.trim()) onDone();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onDone();
        }}
        className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm placeholder:text-muted-foreground pointer-coarse:h-11 pointer-coarse:text-base"
      />
    </form>
  );
}

function Week({ tasks }: { tasks: Task[] }) {
  const { may, change } = useApp();
  const [adding, setAdding] = useState<string>();
  const [isLong, setLong] = useState(false);
  const works = may('tasks:write');
  const open = tasks.filter(({ state }) => state !== 'DONE').sort(byUrgency);
  const late = open.filter(isLate);
  const none = open.filter(({ dueIn }) => dueIn === undefined);
  const later = open.filter(({ dueIn }) => (dueIn ?? 0) > 6);
  const header = (title: ReactNode, count: number, due?: number) => (
    <div className="nw-column-header">
      <div className="flex h-8 items-center gap-2">
        <h2 className="type-small min-w-0 flex-1 truncate">
          {title}
          {count > 0 && <span className="ml-1.5 text-muted-foreground tabular-nums">{count}</span>}
        </h2>
        {works && due !== undefined && (
          <button
            type="button"
            aria-label={`Add a task for ${dueText(due)}`}
            onClick={() => setAdding(String(due))}
            className="inline-flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:size-11"
          >
            <Plus aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>
      {adding !== undefined && adding === String(due) && (
        <QuickAdd state="TODO" dueIn={due} onDone={() => setAdding(undefined)} />
      )}
    </div>
  );
  const days = Array.from({ length: 7 }, (_, day) => ({
    id: String(day),
    label: dueText(day),
    items: open.filter(({ dueIn }) => dueIn === day),
    header: header(
      <>
        <span className="font-semibold">{day === 0 ? 'Today' : weekday(day * DAY)}</span>{' '}
        <span className="text-muted-foreground">{dayText(day * DAY).split(' ')[0]}</span>
      </>,
      0,
      day,
    ),
  }));
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div
        className="nw-week min-h-0 flex-1"
        data-late={late.length > 0 || undefined}
        style={{
          gridTemplateColumns: `15rem ${days
            .map(({ items }) => (items.length > 0 ? 'minmax(13rem,1.6fr)' : 'minmax(7rem,1fr)'))
            .join(' ')}`,
        }}
      >
        <Board
          isFloating
          columnClassName="nw-column"
          canDrag={() => works}
          onMove={(task, to) => {
            const dueIn = to === 'none' ? undefined : Number(to);
            if (to === 'late' || dueIn === task.dueIn) return;
            change(
              { type: 'edit-task', id: task.id, next: { dueIn }, what: 'date' },
              'Date changed',
            );
          }}
          renderItem={(task) => <Card task={task} isSmall />}
          columns={[
            ...(late.length > 0
              ? [
                  {
                    id: 'late',
                    label: 'Late',
                    items: isLong ? late : late.slice(0, 20),
                    header: header(
                      <span className="font-semibold text-status-critical-foreground">Late</span>,
                      late.length,
                    ),
                  },
                ]
              : []),
            {
              id: 'none',
              label: 'No date',
              items: isLong ? none : none.slice(0, 20),
              header: header(<span className="font-semibold">No date</span>, none.length),
            },
            ...days,
          ]}
        />
      </div>
      {(later.length > 0 || (!isLong && Math.max(late.length, none.length) > 20)) && (
        <div className="type-small flex shrink-0 flex-wrap items-center gap-x-3 border-t px-4 py-2 text-muted-foreground sm:px-6">
          {later.length > 0 && `${later.length} more are due after this week.`}
          {!isLong && Math.max(late.length, none.length) > 20 && (
            <Button variant="ghost" size="sm" onClick={() => setLong(true)}>
              Show all late and undated tasks
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
