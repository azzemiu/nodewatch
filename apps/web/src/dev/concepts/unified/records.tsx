import { CirclePause, CirclePlay, Ellipsis, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useApp } from './app';
import { CoverageNote, RANGES, type RangeId, RangePicker, ResponseChart } from './charts';
import { useDialog } from './dialogs';
import {
  answeredAt,
  type Asset,
  clock,
  type Comment,
  conditionAt,
  coverageText,
  DAY,
  dueText,
  duration,
  failedAt,
  type Incident,
  isLate,
  KINDS,
  lastCheck,
  type Member,
  moment,
  outageOf,
  percent,
  plural,
  PRIORITIES,
  PRIORITY,
  SEVERITY,
  slowness,
  type Stage,
  stageOf,
  type Task,
  TASK_KIND,
  TASK_STATES,
  uptimeOf,
} from './model';
import {
  Chooser,
  Face,
  Fact,
  Finding,
  HealthIcon,
  KIND_ICON,
  LINK,
  PersonChooser,
  PriorityIcon,
  SectionTitle,
  StageMark,
  TaskIcon,
  VALUE_BUTTON,
  Who,
} from './parts';

/** The space and the order that all records share. */
export function Record({ children }: { children: ReactNode }) {
  return <div className="nw-record">{children}</div>;
}

/** Why a record is shown, in the list of what waits for somebody. */
const Reason = ({ children }: { children: ReactNode }) =>
  children ? (
    <p className="type-small mt-1.5 max-w-[64ch] text-pretty text-muted-foreground">{children}</p>
  ) : null;

/** One answer of the first row: a small name above and the value below. */
function Glance({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="type-caption text-muted-foreground">{label}</dt>
      <dd className="type-small mt-0.5 flex min-h-7 min-w-0 items-center font-medium">
        {children}
      </dd>
    </div>
  );
}

interface RecordTab {
  id: string;
  label: string;
  count?: number;
  content: ReactNode;
}
/** Everything that is not needed at first. What is urgent stands above the tabs, never inside. */
function RecordTabs({ tabs }: { tabs: RecordTab[] }) {
  const [open, setOpen] = useState(tabs[0]!.id);
  return (
    <Tabs.Root value={open} onValueChange={setOpen} className="flex flex-col gap-(--nw-gap)">
      <Tabs.List aria-label="Parts of this record" className="nw-tabs flex gap-5 overflow-x-auto">
        {tabs.map(({ id, label, count }) => (
          <Tabs.Trigger key={id} value={id} className="type-small whitespace-nowrap">
            {label}
            {count !== undefined && count > 0 && (
              <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{count}</span>
            )}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {tabs.map(({ id, content }) => (
        <Tabs.Content key={id} value={id} className="flex flex-col gap-(--nw-gap) rounded-sm">
          {content}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}

// ---------------------------------------------------------------------------------------------
// Comments and history

interface Event {
  at: number;
  text: string;
  isStrong?: boolean;
}

/** What happened and what people wrote, in one order. */
function Thread({
  on,
  id,
  comments,
  events = [],
  next,
}: {
  on: 'incident' | 'task';
  id: string;
  comments: Comment[];
  events?: Event[];
  /** What is still missing, at the end of the line. */
  next?: string | undefined;
}) {
  const { may, change, personOf, me } = useApp();
  const [text, setText] = useState('');
  const [isLong, setLong] = useState(false);
  const send = () => {
    if (!text.trim()) return;
    change({ type: 'comment', on, id, text: text.trim() });
    setText('');
  };
  const entries = [
    ...events.map((event) => ({ ...event, comment: undefined })),
    ...comments.map((comment) => ({
      at: comment.at,
      text: comment.text,
      comment,
      isStrong: false,
    })),
  ].sort((a, b) => a.at - b.at);
  // The beginning explains the rest, and the end is what is new.
  const hidden = isLong || entries.length <= 8 ? 0 : entries.length - 6;
  const shown = hidden ? [...entries.slice(0, 2), ...entries.slice(2 + hidden)] : entries;
  return (
    <div>
      {hidden > 0 && (
        <Button variant="ghost" size="sm" className="-ml-2.5" onClick={() => setLong(true)}>
          Show {hidden} entries in between
        </Button>
      )}
      {(entries.length > 0 || next) && (
        <ol className="nw-thread">
          {shown.map(({ at, text: entry, comment, isStrong }) =>
            comment ? (
              <li key={comment.id} className="group/comment relative flex gap-3 py-2">
                <Face person={personOf(comment.by)} className="relative bg-secondary" />
                <div className="min-w-0 flex-1">
                  <p className="type-small">
                    <span className="font-medium">
                      {personOf(comment.by)?.name ?? 'Former member'}
                    </span>
                    <time className="type-caption ml-2 text-muted-foreground tabular-nums">
                      {moment(at)}
                    </time>
                  </p>
                  <p className="type-small max-w-[70ch] text-pretty break-words whitespace-pre-wrap">
                    {entry}
                  </p>
                </div>
                {(comment.by === me || may('comments:moderate')) && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete the comment"
                    title="Delete"
                    className="opacity-0 group-hover/comment:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                    onClick={() =>
                      change(
                        { type: 'delete-comment', on, id, commentId: comment.id },
                        'Comment deleted',
                      )
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </li>
            ) : (
              <li key={`${at}-${entry}`} className="relative flex items-baseline gap-3 py-1.5">
                <span aria-hidden="true" className="relative flex w-6 shrink-0 justify-center">
                  <span
                    className={cn(
                      'size-2 -translate-y-px rounded-full',
                      isStrong ? 'bg-foreground' : 'bg-input',
                    )}
                  />
                </span>
                <span
                  className={cn('type-small min-w-0 flex-1', !isStrong && 'text-muted-foreground')}
                >
                  {entry}
                </span>
                <time className="type-caption shrink-0 text-muted-foreground tabular-nums">
                  {moment(at)}
                </time>
              </li>
            ),
          )}
          {next && (
            <li className="relative flex items-baseline gap-3 py-1.5">
              <span aria-hidden="true" className="relative flex w-6 shrink-0 justify-center">
                <span className="size-2.5 translate-y-px rounded-full border-2 border-brand bg-background" />
              </span>
              <span className="type-small min-w-0 flex-1 font-medium">{next}</span>
            </li>
          )}
        </ol>
      )}
      {may('comments:write') ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          className="mt-3 flex items-end gap-2"
        >
          <Textarea
            aria-label="Write a comment"
            placeholder="Write a comment"
            rows={1}
            value={text}
            onChange={({ target }) => setText(target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                send();
              }
            }}
            className="field-sizing-content max-h-40 min-h-9 py-1.5"
          />
          <Button type="submit" variant="outline" aria-disabled={!text.trim()}>
            Comment
          </Button>
        </form>
      ) : (
        <p className="type-small mt-2 text-muted-foreground">Viewers can read the comments.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Incidents

/** One range that shows the whole incident with some time around it. */
const rangeFor = (minutes: number): RangeId =>
  (RANGES.find((range) => range.minutes >= minutes * 1.25) ?? RANGES[4]).id;

const NEXT: Record<Stage, string | undefined> = {
  OPEN: 'Waiting for somebody to acknowledge it',
  ACKNOWLEDGED: 'Waiting for two successful checks in a row',
  RECOVERED: 'Waiting for the outcome',
  RESOLVED: undefined,
};

/** The one thing that brings an incident forward. Without one, there is nothing to press. */
export function IncidentStep({ incident }: { incident: Incident }) {
  const { may, change, assetOf, responsibleFor, me } = useApp();
  const show = useDialog();
  const stage = stageOf(incident);
  const person = responsibleFor(incident);
  const name = assetOf(incident.assetId)?.name;
  if (stage === 'RESOLVED' || !may('incidents:respond')) return null;
  if (stage === 'ACKNOWLEDGED' && person) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
      {stage === 'OPEN' && (
        <Button
          title="Shortcut: E"
          onClick={() =>
            change({ type: 'acknowledge', ids: [incident.id] }, `${name} acknowledged`)
          }
        >
          Acknowledge
        </Button>
      )}
      {stage === 'RECOVERED' && (
        <Button title="Shortcut: E" onClick={() => show({ type: 'resolve', incident })}>
          Resolve
        </Button>
      )}
      {!person && (
        <PersonChooser
          label="Who is responsible"
          value={undefined}
          onSelect={(id) =>
            change({ type: 'assign-incident', id: incident.id, to: id }, 'Assigned')
          }
        >
          <Button variant="outline" className="pointer-coarse:min-h-11">
            Assign
          </Button>
        </PersonChooser>
      )}
      <p className="type-caption min-w-48 flex-1 text-pretty text-muted-foreground">
        {stage === 'OPEN'
          ? !person
            ? 'Acknowledging makes you responsible.'
            : person.id === me
              ? 'Tells the team that you work on it.'
              : `Tells the team that somebody works on it. ${person.name} stays responsible.`
          : stage === 'RECOVERED'
            ? 'It answers again. Write down the outcome to close it.'
            : null}
      </p>
    </div>
  );
}

export function IncidentRecord({ incident, reason }: { incident: Incident; reason?: string }) {
  const app = useApp();
  const { workspace, now, assetOf, taskOf, responsibleFor, personOf, go, openTarget, may, change } =
    app;
  const [picked, setPicked] = useState<{ id: string; range: RangeId }>();
  const asset = assetOf(incident.assetId);
  if (!asset) return null;
  const stage = stageOf(incident);
  const { openedAt, recoveredAt, acknowledged, resolved } = incident;
  const outage = outageOf(incident, now);
  // Old incidents end soon after the recovery, so that the chart shows them and not today.
  const end = resolved
    ? Math.min(now, Math.round((recoveredAt ?? resolved.at) + Math.max(20, outage * 0.4)))
    : now;
  const range = picked?.id === incident.id ? picked.range : rangeFor(end - openedAt);
  const condition = conditionAt(asset, now);
  const task = taskOf(incident);
  const person = responsibleFor(incident);
  const followUps = workspace.tasks.filter(
    ({ incidentId, kind }) => incidentId === incident.id && kind !== 'PRIMARY',
  );
  const nearby = workspace.incidents.filter(
    (other) => other !== incident && Math.abs(other.openedAt - openedAt) <= 10,
  );
  const earlier = workspace.incidents.filter(
    (other) => other !== incident && other.assetId === asset.id && other.openedAt < openedAt,
  );
  const answered = answeredAt(incident);
  const nameOf = (id: string) => personOf(id)?.name ?? 'Somebody';
  const events: Event[] = [
    { at: failedAt(incident), text: `First failed check: ${incident.problem}` },
    { at: openedAt, text: 'Third failed check in a row, the incident opened', isStrong: true },
    ...(acknowledged
      ? [
          {
            at: acknowledged.at,
            text: `${nameOf(acknowledged.by)} acknowledged it`,
            isStrong: true,
          },
        ]
      : []),
    ...(answered === undefined
      ? []
      : [{ at: answered, text: `It answers again after ${duration(outage)}` }]),
    ...(recoveredAt === undefined
      ? []
      : [{ at: recoveredAt, text: 'Second successful check, recovery confirmed', isStrong: true }]),
    ...(resolved
      ? [{ at: resolved.at, text: `${nameOf(resolved.by)} resolved it`, isStrong: true }]
      : []),
  ];
  const openIncident = (id: string) => go({ screen: 'incidents', item: id });
  const link = (entry: Task) => (
    <button
      type="button"
      className={VALUE_BUTTON}
      onClick={() => openTarget({ screen: 'tasks', item: entry.id })}
    >
      <TaskIcon state={entry.state} />
      <span className="truncate">{entry.title}</span>
    </button>
  );
  return (
    <Record>
      <header>
        <p className="type-caption text-muted-foreground tabular-nums">
          {incident.id}, {SEVERITY[asset.importance].toLowerCase()} severity
        </p>
        <h2 className="type-h2 mt-0.5 break-words">{asset.name}</h2>
        <p className="type-small mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {resolved ? (
            incident.problem
          ) : (
            <>
              <Finding condition={condition} hasIcon />
              {recoveredAt !== undefined && (
                <span className="text-muted-foreground">after {incident.problem}</span>
              )}
            </>
          )}
        </p>
        <Reason>{reason}</Reason>
      </header>
      <dl className="nw-glance">
        <Glance label="Response">
          <StageMark stage={stage} />
        </Glance>
        <Glance label={recoveredAt === undefined ? 'Down for' : 'Was down for'}>
          {duration(outage)}
        </Glance>
        <Glance label="Since">{moment(failedAt(incident))}</Glance>
        <Glance label="Responsible">
          <AssignValue
            person={person}
            label="Who is responsible"
            isFixed={!may('tasks:write') || stage === 'RESOLVED'}
            onSelect={(id) =>
              change({ type: 'assign-incident', id: incident.id, to: id }, 'Assigned')
            }
          />
        </Glance>
      </dl>
      <IncidentStep incident={incident} />
      <RecordTabs
        key={incident.id}
        tabs={[
          {
            id: 'overview',
            label: 'Overview',
            content: (
              <>
                {resolved && (
                  <section aria-label="Outcome" className="rounded-lg bg-muted px-4 py-3">
                    <h3 className="type-h4">Outcome</h3>
                    <p className="type-small mt-0.5 max-w-[70ch] text-pretty">{resolved.outcome}</p>
                    {followUps.map((entry) => (
                      <p key={entry.id} className="mt-1">
                        {link(entry)}
                      </p>
                    ))}
                  </section>
                )}
                <section aria-label="Response time">
                  <SectionTitle
                    className="mb-3 flex-wrap"
                    action={
                      <RangePicker
                        value={range}
                        onChange={(next) => setPicked({ id: incident.id, range: next })}
                      />
                    }
                  >
                    Response time
                    {end < now - DAY && (
                      <span className="type-small ml-2 font-normal text-muted-foreground">
                        until {moment(end)}
                      </span>
                    )}
                  </SectionTitle>
                  <ResponseChart
                    asset={asset}
                    now={end}
                    range={range}
                    marks={[
                      ...(acknowledged ? [{ at: acknowledged.at, label: 'Acknowledged' }] : []),
                      ...(recoveredAt === undefined
                        ? []
                        : [{ at: recoveredAt, label: 'Recovered' }]),
                    ]}
                  />
                </section>
                <section aria-label="What happened">
                  <SectionTitle className="mb-1">What happened</SectionTitle>
                  <Thread
                    on="incident"
                    id={incident.id}
                    events={events}
                    comments={incident.comments}
                    next={NEXT[stage]}
                  />
                </section>
              </>
            ),
          },
          {
            id: 'related',
            label: 'Related',
            count: nearby.length + earlier.length,
            content: (
              <>
                {nearby.length > 0 && (
                  <Related
                    title="Failed within 10 minutes of it"
                    incidents={nearby}
                    onOpen={openIncident}
                  />
                )}
                {earlier.length > 0 && (
                  <Related
                    title="Earlier on this asset"
                    incidents={earlier}
                    hasOutcome
                    onOpen={openIncident}
                  />
                )}
                {nearby.length + earlier.length === 0 && (
                  <p className="type-small text-muted-foreground">
                    Nothing else failed at this time, and this asset had no earlier incident.
                  </p>
                )}
              </>
            ),
          },
          {
            id: 'details',
            label: 'Details',
            content: (
              <dl className="max-w-xl">
                <Fact label="Asset">
                  <button
                    type="button"
                    className={cn(VALUE_BUTTON, 'text-brand')}
                    onClick={() => openTarget({ screen: 'assets', item: asset.id })}
                  >
                    <span className="truncate">{asset.name}</span>
                  </button>
                </Fact>
                <Fact label="Task">
                  {task ? link(task) : <span className="text-muted-foreground">None</span>}
                </Fact>
                {followUps.map((entry) => (
                  <Fact key={entry.id} label="Follow-up">
                    {link(entry)}
                  </Fact>
                ))}
                <Fact label="Found by">
                  {asset.monitor
                    ? `A check every ${asset.monitor.interval === 1 ? 'minute' : `${asset.monitor.interval} minutes`}`
                    : 'A check that was removed'}
                </Fact>
                {asset.monitor && (
                  <Fact label="Address">
                    <span className="min-w-0 break-words">{asset.monitor.url}</span>
                  </Fact>
                )}
                <Fact label="Site">{asset.site}</Fact>
              </dl>
            ),
          },
        ]}
      />
    </Record>
  );
}

function AssignValue({
  person,
  label,
  isFixed,
  onSelect,
}: {
  person: Member | undefined;
  label: string;
  isFixed: boolean;
  onSelect: (id: string | undefined) => void;
}) {
  if (isFixed) return <Who person={person} />;
  return (
    <PersonChooser label={label} value={person?.id} onSelect={onSelect}>
      <button type="button" className={VALUE_BUTTON}>
        <Who person={person} />
        <span className="sr-only">, change</span>
      </button>
    </PersonChooser>
  );
}

function Related({
  title,
  incidents,
  onOpen,
  hasOutcome = false,
}: {
  title: string;
  incidents: Incident[];
  onOpen: (id: string) => void;
  hasOutcome?: boolean;
}) {
  const { assetOf, now } = useApp();
  const [isLong, setLong] = useState(false);
  const shown = isLong ? incidents : incidents.slice(0, 4);
  return (
    <section aria-label={title}>
      <SectionTitle count={incidents.length} className="mb-1">
        {title}
      </SectionTitle>
      <ul className="-mx-2">
        {shown.map((incident) => (
          <li key={incident.id}>
            <button
              type="button"
              onClick={() => onOpen(incident.id)}
              className="type-small block w-full rounded-md px-2 py-2 text-left transition-colors hover:bg-accent"
            >
              <span className="flex justify-between gap-3">
                <span className="truncate">
                  {hasOutcome
                    ? `${incident.problem}, ${duration(outageOf(incident, now))}`
                    : assetOf(incident.assetId)?.name}
                </span>
                <span className="type-caption shrink-0 text-muted-foreground tabular-nums">
                  {moment(incident.openedAt)}
                </span>
              </span>
              <span className="type-caption line-clamp-2 text-muted-foreground">
                {hasOutcome ? incident.resolved?.outcome : incident.problem}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {incidents.length > 4 && (
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => setLong(!isLong)}>
          {isLong ? 'Show fewer' : `Show ${incidents.length - 4} more`}
        </Button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Tasks

const DUE = [undefined, 0, 1, 2, 3, 7, 14, 30];

export function TaskRecord({ task, reason }: { task: Task; reason?: string }) {
  const { may, change, personOf, assetOf, workspace, openTarget, me } = useApp();
  const show = useDialog();
  const works = may('tasks:write');
  const isPrimary = task.kind === 'PRIMARY';
  const asset = assetOf(task.assetId);
  const incident = workspace.incidents.find(({ id }) => id === task.incidentId);
  const person = personOf(task.assigneeId);
  const state = TASK_STATES.find(({ id }) => id === task.state)!;
  const edit = (next: Partial<Task>, what: string) =>
    change({ type: 'edit-task', id: task.id, next, what }, 'Task changed');
  return (
    <Record>
      <header className="pr-8">
        <p className="type-caption text-muted-foreground">
          <span className="tabular-nums">{task.id}</span>
          {task.kind !== 'PLANNED' && ` · ${TASK_KIND[task.kind]} task`}
        </p>
        <h2 className="type-h2 mt-0.5 break-words">{task.title}</h2>
        {task.description && (
          <p className="type-small mt-2 max-w-[70ch] text-pretty whitespace-pre-wrap">
            {task.description}
          </p>
        )}
        <Reason>{reason}</Reason>
        {works && (
          <div className="mt-4 flex flex-wrap gap-2">
            {isPrimary && incident && stageOf(incident) !== 'RESOLVED' ? (
              <Button onClick={() => openTarget({ screen: 'incidents', item: incident.id })}>
                Open the incident
              </Button>
            ) : (
              !isPrimary &&
              (task.state === 'DONE' ? (
                <Button
                  variant="outline"
                  onClick={() =>
                    change({ type: 'move-task', id: task.id, to: 'TODO' }, 'Task reopened')
                  }
                >
                  Reopen
                </Button>
              ) : (
                <Button
                  title="Shortcut: E"
                  onClick={() =>
                    change({ type: 'move-task', id: task.id, to: 'DONE' }, 'Task done')
                  }
                >
                  Mark as done
                </Button>
              ))
            )}
            {!person && task.state !== 'DONE' && (
              <Button variant="outline" onClick={() => edit({ assigneeId: me }, 'assignee')}>
                Assign to me
              </Button>
            )}
            <Button variant="outline" onClick={() => show({ type: 'task', task })}>
              <Pencil aria-hidden="true" />
              Edit
            </Button>
          </div>
        )}
        {isPrimary && task.state !== 'DONE' && (
          <p className="type-small mt-3 max-w-[60ch] text-pretty text-muted-foreground">
            It belongs to an incident. It starts when somebody acknowledges the incident, and ends
            when the incident is resolved.
          </p>
        )}
      </header>
      <dl className="nw-facts">
        <Fact label="Status">
          {works && !isPrimary ? (
            <Chooser
              label="Status"
              value={task.state}
              options={TASK_STATES.map(({ id, label }) => ({ id, label }))}
              onSelect={(id) =>
                change({ type: 'move-task', id: task.id, to: id as Task['state'] }, 'Task moved')
              }
            >
              <button type="button" className={VALUE_BUTTON}>
                <TaskIcon state={task.state} />
                {state.label}
                <span className="sr-only">, change</span>
              </button>
            </Chooser>
          ) : (
            <span className="flex items-center gap-2">
              <TaskIcon state={task.state} />
              {state.label}
            </span>
          )}
        </Fact>
        <Fact label="Assignee">
          <AssignValue
            person={person}
            label="Assignee"
            isFixed={!works}
            onSelect={(id) => edit({ assigneeId: id }, 'assignee')}
          />
        </Fact>
        <Fact label="Priority">
          {works ? (
            <Chooser
              label="Priority"
              value={task.priority}
              options={PRIORITIES.map((id) => ({
                id,
                label: PRIORITY[id],
                node: (
                  <span className="flex items-center gap-2">
                    <PriorityIcon priority={id} />
                    {PRIORITY[id]}
                  </span>
                ),
              }))}
              onSelect={(id) => edit({ priority: id as Task['priority'] }, 'priority')}
            >
              <button type="button" className={VALUE_BUTTON}>
                <PriorityIcon priority={task.priority} />
                <span aria-hidden="true">{PRIORITY[task.priority]}</span>
                <span className="sr-only">, change</span>
              </button>
            </Chooser>
          ) : (
            <span className="flex items-center gap-2">
              <PriorityIcon priority={task.priority} />
              <span aria-hidden="true">{PRIORITY[task.priority]}</span>
            </span>
          )}
        </Fact>
        <Fact label="Due">
          {works ? (
            <Chooser
              label="Due date"
              searchFrom={99}
              value={String(task.dueIn)}
              options={DUE.map((due) => ({ id: String(due), label: dueText(due) }))}
              onSelect={(id) =>
                edit({ dueIn: id === 'undefined' ? undefined : Number(id) }, 'date')
              }
            >
              <button
                type="button"
                className={cn(VALUE_BUTTON, isLate(task) && 'text-status-critical-foreground')}
              >
                {dueText(task.dueIn)}
                <span className="sr-only">, change</span>
              </button>
            </Chooser>
          ) : (
            dueText(task.dueIn)
          )}
        </Fact>
        {asset && (
          <Fact label="Asset">
            <button
              type="button"
              className={cn(VALUE_BUTTON, 'text-brand')}
              onClick={() => openTarget({ screen: 'assets', item: asset.id })}
            >
              <span className="truncate">{asset.name}</span>
            </button>
          </Fact>
        )}
        {incident && (
          <Fact label="Incident">
            <button
              type="button"
              className={cn(VALUE_BUTTON, 'text-brand')}
              onClick={() => openTarget({ screen: 'incidents', item: incident.id })}
            >
              <span className="truncate">
                {incident.id}, {incident.problem}
              </span>
            </button>
          </Fact>
        )}
      </dl>
      <section aria-label="Comments">
        <SectionTitle count={task.comments.length} className="mb-1">
          Comments
        </SectionTitle>
        <Thread key={task.id} on="task" id={task.id} comments={task.comments} />
      </section>
      <p className="type-caption text-pretty text-muted-foreground">
        Created {moment(task.createdAt)}
        {task.completed &&
          `, finished ${moment(task.completed.at)} by ${personOf(task.completed.by)?.name ?? 'somebody'}`}
        {task.labels.length > 0 && `. Labels: ${task.labels.join(', ')}`}
      </p>
    </Record>
  );
}

// ---------------------------------------------------------------------------------------------
// Assets

export function AssetRecord({ asset, reason }: { asset: Asset; reason?: string }) {
  const app = useApp();
  const { may, change, now, dispatch, conditionOf, personOf, workspace, active, openTarget } = app;
  const show = useDialog();
  const [range, setRange] = useState<RangeId>('24h');
  const condition = conditionOf(asset);
  const incident = active.get(asset.id);
  const { monitor } = asset;
  const Icon = KIND_ICON[asset.kind];
  const manages = may('assets:manage');
  const tasks = workspace.tasks.filter(
    ({ assetId, state }) => assetId === asset.id && state !== 'DONE',
  );
  const past = workspace.incidents
    .filter((entry) => entry.assetId === asset.id && stageOf(entry) === 'RESOLVED')
    .sort((a, b) => b.openedAt - a.openedAt);
  const own = new Set(
    workspace.incidents.filter(({ assetId }) => assetId === asset.id).map(({ id }) => id),
  );
  const activity = workspace.activity
    .filter(({ target }) => target?.item && (target.item === asset.id || own.has(target.item)))
    .slice(0, 20);
  const slow = slowness(asset, now);
  const success = lastCheck(asset, now, true);
  const failure = lastCheck(asset, now, false);
  const isPaused = monitor?.pausedAt !== undefined;
  const month = uptimeOf(asset, now, 30 * DAY);
  const monthCoverage = coverageText(month);
  const check = () => {
    dispatch({ type: 'next-check' });
    const next = conditionAt(asset, now + 1);
    toast(`${asset.name}: ${next.finding}`, {
      id: 'check',
      description: `Simulated check at ${clock(now + 1)}`,
    });
  };
  const edit = () => show({ type: 'asset', asset });
  const pause = () =>
    change(
      { type: 'pause', id: asset.id, isPaused: !isPaused },
      isPaused ? 'Checks resumed' : 'Checks paused',
    );
  const PauseIcon = isPaused ? CirclePlay : CirclePause;
  const chart = monitor ? (
    <section aria-label="Response time">
      <SectionTitle
        className="mb-3 flex-wrap"
        action={<RangePicker value={range} onChange={setRange} />}
      >
        Response time
      </SectionTitle>
      <ResponseChart asset={asset} now={now} range={range} />
    </section>
  ) : (
    <section aria-label="Monitoring" className="rounded-lg border border-dashed px-5 py-5">
      <h3 className="type-h3">Not monitored</h3>
      <p className="type-small mt-0.5 max-w-[56ch] text-pretty text-muted-foreground">
        Nodewatch does not know whether it works.
        {may('monitors:manage') && ' Add a check to be told when it goes down.'}
      </p>
      {may('monitors:manage') && (
        <Button variant="outline" className="mt-3" onClick={edit}>
          Set up monitoring
        </Button>
      )}
    </section>
  );
  const tabs: RecordTab[] = [
    { id: 'overview', label: 'Overview', content: chart },
    ...(monitor
      ? [
          {
            id: 'monitoring',
            label: 'Monitoring',
            content: (
              <>
                <section aria-label="Availability">
                  <SectionTitle className="mb-1">Availability</SectionTitle>
                  <table className="type-small w-full max-w-xl tabular-nums">
                    <thead className="type-caption text-left text-muted-foreground">
                      <tr className="border-b">
                        <th className="py-2 font-normal">Period</th>
                        <th className="py-2 text-right font-normal">Available</th>
                        <th className="py-2 text-right font-normal">Down</th>
                        <th className="py-2 text-right font-normal">Measured</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[1, 7, 30].map((days) => {
                        const uptime = uptimeOf(asset, now, days * DAY);
                        return (
                          <tr key={days} className="border-b last:border-0">
                            <th scope="row" className="py-2 text-left font-normal">
                              {days === 1 ? '24 hours' : `${days} days`}
                            </th>
                            <td className="py-2 text-right font-medium">{percent(uptime.share)}</td>
                            <td className="py-2 text-right text-muted-foreground">
                              {uptime.down > 0 ? duration(uptime.down) : 'None'}
                            </td>
                            <td className="py-2 text-right text-muted-foreground">
                              {uptime.coverage === 0
                                ? 'Nothing'
                                : (coverageText(uptime) ?? 'All of it')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <CoverageNote uptime={month} className="mt-2 max-w-xl" />
                </section>
                <section aria-label="Check">
                  <SectionTitle className="mb-1">Check</SectionTitle>
                  <dl className="max-w-xl">
                    <Fact label="Asks">
                      <span className="min-w-0 break-words">{monitor.url}</span>
                    </Fact>
                    <Fact label="How often">
                      {isPaused
                        ? `Paused since ${moment(monitor.pausedAt!)}`
                        : `Every ${monitor.interval === 1 ? 'minute' : `${monitor.interval} minutes`}`}
                    </Fact>
                    <Fact label="Expects">
                      Status {monitor.expected} within {monitor.timeout} s
                    </Fact>
                    <Fact label="Last success">
                      {success === undefined ? 'None yet' : moment(success)}
                    </Fact>
                    <Fact label="Last failure">
                      {failure === undefined ? 'None in 30 days' : moment(failure)}
                    </Fact>
                  </dl>
                </section>
              </>
            ),
          },
        ]
      : []),
    {
      id: 'incidents',
      label: 'Incidents',
      count: past.length + (incident ? 1 : 0),
      content:
        own.size === 0 ? (
          <p className="type-small text-muted-foreground">It had no incidents so far.</p>
        ) : (
          <Related
            title="Past incidents"
            incidents={past}
            hasOutcome
            onOpen={(id) => openTarget({ screen: 'incidents', item: id })}
          />
        ),
    },
    {
      id: 'tasks',
      label: 'Tasks',
      count: tasks.length,
      content: (
        <section aria-label="Open tasks">
          {tasks.length === 0 ? (
            <p className="type-small text-muted-foreground">There are no open tasks for it.</p>
          ) : (
            <ul className="-mx-2">
              {tasks.map((task) => (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => openTarget({ screen: 'tasks', item: task.id })}
                    className="type-small flex min-h-10 w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-accent pointer-coarse:min-h-11"
                  >
                    <TaskIcon state={task.state} />
                    <span className="min-w-0 flex-1 truncate">{task.title}</span>
                    {isLate(task) && (
                      <span className="type-caption shrink-0 font-medium text-status-critical-foreground">
                        {dueText(task.dueIn)}
                      </span>
                    )}
                    <Face person={personOf(task.assigneeId)} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ),
    },
    {
      id: 'activity',
      label: 'Activity',
      content:
        activity.length > 0 ? (
          <ActivityList items={activity} />
        ) : (
          <p className="type-small text-muted-foreground">Nothing has happened yet.</p>
        ),
    },
    {
      id: 'settings',
      label: manages ? 'Settings' : 'Details',
      content: (
        <section aria-label="Settings">
          <dl className="max-w-xl">
            <Fact label="Type">{KINDS[asset.kind].one}</Fact>
            <Fact label="Site">{asset.site}</Fact>
            <Fact label="Address">
              <span className="min-w-0 break-words">{asset.address}</span>
            </Fact>
            <Fact label="Importance">{SEVERITY[asset.importance]}</Fact>
          </dl>
          {manages && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" onClick={edit}>
                <Pencil aria-hidden="true" />
                Edit asset
              </Button>
              {monitor && (
                <Button variant="outline" onClick={pause}>
                  <PauseIcon aria-hidden="true" />
                  {isPaused ? 'Resume checks' : 'Pause checks'}
                </Button>
              )}
            </div>
          )}
        </section>
      ),
    },
  ];
  return (
    <Record>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="type-caption flex items-center gap-1.5 text-muted-foreground">
            <Icon aria-hidden="true" className="size-3.5" />
            {KINDS[asset.kind].one} in {asset.site}
          </p>
          <h2 className="type-h2 mt-0.5 break-words">{asset.name}</h2>
          <p className="type-small mt-1 flex flex-wrap items-center gap-x-2">
            <Finding condition={condition} hasIcon />
            <span className="text-muted-foreground">
              {condition.since !== undefined && `for ${duration(now - condition.since)}`}
              {slow && `${+slow.toFixed(1)} times slower than usual`}
            </span>
          </p>
          <Reason>{reason}</Reason>
        </div>
        <div className="flex flex-wrap gap-2 @max-2xl/detail:w-full">
          {monitor && !isPaused && may('incidents:respond') && (
            <Button variant="outline" onClick={check}>
              <RefreshCw aria-hidden="true" />
              Check now
            </Button>
          )}
          {may('tasks:write') && (
            <Button variant="outline" onClick={() => show({ type: 'task', assetId: asset.id })}>
              <Plus aria-hidden="true" />
              Create task
            </Button>
          )}
          {manages && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={edit}>
                  <Pencil aria-hidden="true" />
                  Edit asset
                </DropdownMenuItem>
                {monitor && (
                  <DropdownMenuItem onSelect={pause}>
                    <PauseIcon aria-hidden="true" />
                    {isPaused ? 'Resume checks' : 'Pause checks'}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => show({ type: 'unavailable', what: 'Deleting assets' })}
                >
                  <Trash2 aria-hidden="true" />
                  Delete asset
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      {incident && (
        <button
          type="button"
          onClick={() => openTarget({ screen: 'incidents', item: incident.id })}
          className={cn(
            'type-small flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors',
            stageOf(incident) === 'RECOVERED'
              ? 'bg-muted hover:border-input'
              : 'border-status-critical-border bg-status-critical-background hover:border-status-critical',
          )}
        >
          <HealthIcon
            health={condition.health === 'HEALTHY' ? 'HEALTHY' : 'DOWN'}
            isQuiet={false}
          />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">
              {stageOf(incident) === 'RECOVERED'
                ? 'Recovered, not resolved yet'
                : 'Active incident'}
            </span>
            <span className="block text-muted-foreground">
              {incident.problem} since {moment(failedAt(incident))}.{' '}
              {app.responsibleFor(incident)?.name ?? 'Nobody'} is responsible.
            </span>
          </span>
          <span className="shrink-0 font-medium text-brand">Open incident</span>
        </button>
      )}

      <dl className="nw-glance">
        <Glance label="Owner">
          <AssignValue
            person={personOf(asset.ownerId)}
            label="Owner"
            isFixed={!manages}
            onSelect={(id) => change({ type: 'own-asset', id: asset.id, to: id }, 'Owner changed')}
          />
        </Glance>
        {monitor && (
          <>
            <Glance label="Available, 30 days">
              <span className="tabular-nums">{percent(month.share)}</span>
              {monthCoverage && (
                <span className="type-caption ml-1.5 font-normal text-muted-foreground">
                  {monthCoverage} measured
                </span>
              )}
            </Glance>
            <Glance label="Last result">
              {success === undefined && failure === undefined
                ? 'None yet'
                : moment(Math.max(success ?? -Infinity, failure ?? -Infinity))}
            </Glance>
          </>
        )}
        <Glance label="Open tasks">
          {tasks.length === 0 ? 'None' : plural(tasks.length, 'task')}
        </Glance>
      </dl>

      <RecordTabs tabs={tabs} />
    </Record>
  );
}

export function ActivityList({
  items,
}: {
  items: ReturnType<typeof useApp>['workspace']['activity'];
}) {
  const { personOf, openTarget, me } = useApp();
  return (
    <ul>
      {items.map(({ id, at, by, text, target }) => {
        const content = (
          <>
            {by && (
              <span className="font-medium">
                {by === me ? 'You' : (personOf(by)?.name ?? 'Former member')}{' '}
              </span>
            )}
            {text}
          </>
        );
        return (
          <li key={id} className="type-small flex items-baseline gap-3 py-1.5">
            <span className="min-w-0 flex-1 text-pretty">
              {target ? (
                <button type="button" className={LINK} onClick={() => openTarget(target)}>
                  {content}
                </button>
              ) : (
                content
              )}
            </span>
            <time className="type-caption shrink-0 text-muted-foreground tabular-nums">
              {moment(at)}
            </time>
          </li>
        );
      })}
    </ul>
  );
}
