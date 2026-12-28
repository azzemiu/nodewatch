import { ChevronDown, ChevronRight, Plus, Search } from 'lucide-react';
import {
  type CSSProperties,
  Fragment,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from 'react';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { Board } from './shared/board';
import { useDialog, useWorkspaceForm } from './shared/dialogs';
import {
  AccountMenu,
  BellIcon,
  Notifications,
  RoleMenu,
  TaskStateMenu,
  useCanEditMember,
  useUnread,
  workOf,
} from './shared/menus';
import {
  type Asset,
  availability,
  bucketsOf,
  clock,
  dayOf,
  dueLabel,
  describeHealth,
  duration,
  feedOf,
  headline,
  healthAt,
  type Incident,
  incidentStateAt,
  KINDS,
  moment,
  monthYear,
  phaseOf,
  plural,
  recoveredAt,
  roleLabel,
  ROLES,
  runsOf,
  sortedByHealth,
  summaryOf,
  type Task,
  TASK_KIND_LABEL,
} from './shared/model';
import { EmptyNote, Face, HealthIcon, HealthText, PhaseText, TaskIcon } from './shared/parts';
import {
  AssetRecord,
  IncidentAction,
  IncidentRecord,
  Invitations,
  MemberRecord,
  TaskRecord,
} from './shared/records';
import { SettingsContent } from './shared/settings';
import { ConceptFrame, DetailPanel, type Layers, WorkspaceMenu } from './shared/shell';
import { type Screen, useApp, useShortcuts } from './shared/use-app';

const showInBar = (tab: HTMLElement | null) => {
  const bar = tab?.parentElement;
  if (tab && bar) bar.scrollLeft = tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;
};
const PAGES: { screen: Screen; label: string }[] = [
  { screen: 'overview', label: 'Timeline' },
  { screen: 'incidents', label: 'Incidents' },
  { screen: 'tasks', label: 'Week' },
  { screen: 'assets', label: 'Assets' },
  { screen: 'members', label: 'Members' },
  { screen: 'settings', label: 'Settings' },
];

/** Everything has a place in time: the past as tracks, the present as a line, work as a week. */
export function Watchline() {
  return (
    <ConceptFrame>
      {(layers) => (
        <div className="flex h-(--app-height) flex-col">
          <TopBar layers={layers} />
          <Content />
        </div>
      )}
    </ConceptFrame>
  );
}

function TopBar({ layers }: { layers: Layers }) {
  const { workspace, minute, screen, go, hasWorkspace, me } = useApp();
  const unread = useUnread();
  const active = summaryOf(workspace, minute).active;
  const chrome =
    'inline-flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-sm transition-colors hover:bg-field-foreground/12 data-[state=open]:bg-field-foreground/16 pointer-coarse:h-11';
  return (
    <header className="wl-bar flex shrink-0 flex-wrap items-center gap-x-1 bg-field px-2 text-field-foreground sm:px-4">
      <NodewatchLogo variant="mark" tone="mono" width={22} className="mr-1 ml-1 shrink-0" />
      <WorkspaceMenu
        layers={layers}
        className="w-96"
        renderWorkspace={(entry, isOpen) => (
          <span className="grid w-full gap-1.5">
            <span className="flex items-baseline justify-between gap-3">
              <span className={cn('truncate', isOpen ? 'font-semibold' : 'font-medium')}>
                {entry.name}
              </span>
              <span className="type-caption shrink-0 text-muted-foreground">
                {roleLabel(entry.role)}
              </span>
            </span>
            <MiniTracks assets={entry.assets} minute={minute} />
            <span className="type-caption text-muted-foreground">{headline(entry, minute)}</span>
          </span>
        )}
      >
        <button type="button" className={cn(chrome, 'min-w-0 shrink font-semibold')}>
          <span className="max-w-[46vw] truncate sm:max-w-56">
            {hasWorkspace ? workspace.name : 'No workspace yet'}
          </span>
          <ChevronDown aria-hidden="true" className="size-3.5 opacity-80" />
          <span className="sr-only">Switch workspace</span>
        </button>
      </WorkspaceMenu>
      {hasWorkspace && (
        <nav
          aria-label="Main"
          className="relative order-last -mx-2 flex w-[calc(100%+1rem)] [scrollbar-width:none] overflow-x-auto px-2 min-[52rem]:order-none min-[52rem]:mx-3 min-[52rem]:w-auto min-[52rem]:overflow-visible min-[52rem]:px-0"
        >
          {PAGES.map(({ screen: page, label }) => (
            <button
              key={page}
              // On phones, the bar scrolls. The current page must be in it.
              ref={screen === page ? showInBar : undefined}
              type="button"
              aria-current={screen === page ? 'page' : undefined}
              onClick={() => go({ screen: page })}
              className="wl-tab relative h-11 shrink-0 px-2.5 text-sm min-[52rem]:h-13"
            >
              {label}
              {page === 'incidents' && active > 0 && (
                <span className="ml-1.5 rounded-full bg-field-foreground px-1.5 text-xs font-semibold text-field tabular-nums">
                  {active}
                </span>
              )}
            </button>
          ))}
        </nav>
      )}
      <div className="ml-auto flex h-13 items-center gap-0.5">
        <button type="button" className={chrome} onClick={layers.openPalette}>
          <Search aria-hidden="true" className="size-4" />
          <span className="max-xl:sr-only">Search</span>
          <span className="hidden items-center text-xs opacity-80 xl:inline-flex">Ctrl K</span>
        </button>
        {hasWorkspace && (
          <Notifications>
            <button type="button" className={chrome}>
              <BellIcon count={unread} />
              <span className="sr-only">Notifications, {unread} unread</span>
            </button>
          </Notifications>
        )}
        <AccountMenu>
          <button type="button" className={cn(chrome, 'px-1')}>
            <Face person={me} className="size-7 bg-field-foreground/16 text-field-foreground" />
            <span className="sr-only">Account and theme</span>
          </button>
        </AccountMenu>
      </div>
    </header>
  );
}

function Content() {
  const { screen, hasWorkspace, workspace } = useApp();
  if (!hasWorkspace || screen === 'new-workspace') return <NewWorkspace />;
  const pages: Record<Exclude<Screen, 'new-workspace'>, ReactNode> = {
    overview: <Timeline key={workspace.id} />,
    incidents: <Incidents />,
    tasks: <Week />,
    assets: <Assets />,
    members: <Members />,
    settings: (
      <Page title="Settings">
        <div className="max-w-4xl">
          <SettingsContent key={workspace.id + workspace.name} />
        </div>
      </Page>
    ),
  };
  return pages[screen];
}
function Page({
  title,
  text,
  actions,
  children,
  panel,
}: {
  title: string;
  text?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  panel?: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1">
      <main
        id="content"
        tabIndex={-1}
        className="min-w-0 flex-1 overflow-y-auto px-4 pb-16 outline-none sm:px-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pt-5 pb-4">
          <div>
            <h1 className="type-h2">{title}</h1>
            {text && <p className="type-small mt-0.5 text-muted-foreground">{text}</p>}
          </div>
          {actions}
        </div>
        {children}
      </main>
      {panel}
    </div>
  );
}
const PANEL = 'w-96 shrink-0 border-l bg-surface p-5';

/** The last three hours of a few services, one line each. */
function MiniTracks({ assets, minute }: { assets: Asset[]; minute: number }) {
  const services = sortedByHealth(
    assets.filter(({ monitor }) => monitor),
    minute,
  ).slice(0, 5);
  if (services.length === 0) return null;
  return (
    <span aria-hidden="true" className="grid gap-[3px]">
      {services.map((asset) => (
        <span key={asset.id} className="flex h-[3px] gap-px overflow-hidden rounded-full">
          {runsOf(asset, minute - 179, minute).map((run) => (
            <span
              key={run.from}
              style={{ flexGrow: run.to - run.from + 1 }}
              className={cn(
                run.outcome === 'success' && 'bg-muted-foreground/35',
                run.outcome === 'failure' && 'bg-status-critical',
                run.outcome === 'missing' && 'bg-transparent',
              )}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

const RANGES = [
  { hours: 3, step: 30 },
  { hours: 12, step: 120 },
  { hours: 24, step: 240 },
];
const TRACK_HEIGHT = 40;

function Timeline() {
  const { workspace, minute, canManage, go, item } = useApp();
  const show = useDialog();
  const [hours, setHours] = useState(3);
  /** Minutes before now. */
  const [offset, setOffset] = useState(0);
  const span = hours * 60;
  const step = RANGES.find((range) => range.hours === hours)?.step ?? 30;
  const at = minute - offset;
  const from = minute - span;
  const services = useMemo(
    () =>
      sortedByHealth(
        workspace.assets.filter(({ monitor }) => monitor),
        minute,
      ),
    [workspace.assets, minute],
  );
  const selected = workspace.assets.find(({ id }) => id === item);
  const move = (minutes: number) =>
    setOffset((before) => Math.max(0, Math.min(span, before - minutes)));
  useShortcuts({
    ArrowLeft: () => move(-1),
    ArrowRight: () => move(1),
    n: () => setOffset(0),
  });

  if (services.length === 0) {
    return (
      <Page title="Timeline">
        <div className="relative mt-6 border-t-2 border-dashed border-input pt-2">
          <span className="absolute -top-[7px] right-0 size-3 rounded-full bg-brand" />
          <p className="type-caption text-right text-muted-foreground tabular-nums">
            Now, {clock(minute)}
          </p>
          <EmptyNote
            title="The line starts with your first service"
            action={
              canManage && (
                <Button onClick={() => show({ type: 'asset' })}>
                  <Plus aria-hidden="true" />
                  Add a service
                </Button>
              )
            }
          >
            Nodewatch asks it every minute whether it answers. Each answer extends its line here,
            and three failures in a row open an incident.
          </EmptyNote>
        </div>
      </Page>
    );
  }
  const past = offset > 0;
  return (
    <div className="flex min-h-0 flex-1">
      <main
        id="content"
        tabIndex={-1}
        className="flex min-w-0 flex-1 flex-col overflow-y-auto outline-none"
      >
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-5 pb-4 sm:px-6">
          <div className="min-w-0">
            <p
              className={cn(
                'type-small tabular-nums',
                past ? 'text-brand' : 'text-muted-foreground',
              )}
            >
              {past ? `At ${moment(at)}, ${duration(offset)} ago` : `Now, ${clock(minute)}`}
            </p>
            <h1 aria-live="polite" className="type-h2 text-balance">
              {headline(workspace, at)}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {past && (
              <Button variant="secondary" size="sm" onClick={() => setOffset(0)}>
                Back to now
              </Button>
            )}
            <div
              role="group"
              aria-label="Period"
              className="flex rounded-md border bg-background p-0.5"
            >
              {RANGES.map(({ hours: value }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={hours === value}
                  onClick={() => {
                    setHours(value);
                    setOffset(Math.min(offset, value * 60));
                  }}
                  className="h-7 rounded-sm px-2.5 text-sm text-muted-foreground tabular-nums transition-colors hover:text-foreground aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-foreground pointer-coarse:h-11"
                >
                  {value} h
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="wl-tracks relative">
          <Axis from={from} minute={minute} step={step} />
          <ul>
            {services.map((asset) => (
              <Track
                key={asset.id}
                asset={asset}
                from={from}
                at={at}
                isSelected={asset.id === item}
                onSelect={() => go({ item: asset.id === item ? undefined : asset.id })}
              />
            ))}
          </ul>
          <Cursor offset={offset} span={span} at={at} onChange={setOffset} />
        </div>
        <p className="type-caption px-4 py-4 text-muted-foreground sm:px-6">
          A line rises when a service answers more slowly than usual. It breaks when checks fail.
        </p>
        <div className="xl:hidden">
          <Journal at={at} onMove={(to) => setOffset(Math.max(0, Math.min(span, minute - to)))} />
        </div>
      </main>
      {!selected && (
        <aside
          aria-label="What happened"
          className="w-80 shrink-0 overflow-y-auto border-l bg-surface max-xl:hidden 2xl:w-96"
        >
          <Journal at={at} onMove={(to) => setOffset(Math.max(0, Math.min(span, minute - to)))} />
        </aside>
      )}
      <DetailPanel
        title={selected?.name}
        onClose={() => go({ replace: true })}
        className={cn(PANEL, 'w-80 2xl:w-96')}
      >
        {selected && <AssetRecord asset={selected} />}
      </DetailPanel>
    </div>
  );
}

function Axis({ from, minute, step }: { from: number; minute: number; step: number }) {
  const span = minute - from;
  // Full half hours, and not distances from now.
  const first = Math.ceil((from + 32) / step) * step - 32;
  const ticks = [];
  for (let at = first; at < minute; at += step) ticks.push(at);
  return (
    <div className="wl-row type-caption sticky top-0 z-20 h-8 border-b bg-background text-muted-foreground tabular-nums">
      <span className="self-center pl-4 max-sm:hidden sm:pl-6">Service</span>
      <span aria-hidden="true" className="wl-lane relative">
        {ticks.map((at) => (
          <span
            key={at}
            style={{ left: `${((at - from) / span) * 100}%` }}
            className={cn(
              'absolute top-1/2 -translate-1/2',
              // The label of the line needs the room.
              (minute - at) / span < 0.07 && 'invisible',
            )}
          >
            {clock(at)}
          </span>
        ))}
      </span>
      <span className="self-center pr-4 text-right max-sm:hidden sm:pr-6">State</span>
    </div>
  );
}

/** The height of the line is the response time compared with the usual one. */
function linePath(asset: Asset, from: number, to: number): string {
  const count = 120;
  const base = asset.monitor?.base ?? 1;
  let path = '';
  let isDrawing = false;
  bucketsOf(asset, from, to, count).forEach(({ ms, failures }, index) => {
    if (ms === undefined || failures > 0) {
      isDrawing = false;
      return;
    }
    const ratio = Math.min(Math.max(ms / base, 0.8), 4);
    const y = TRACK_HEIGHT * 0.72 - (ratio - 1) * 8;
    path += `${isDrawing ? 'L' : 'M'}${(((index + 0.5) / count) * 100).toFixed(2)} ${y.toFixed(1)}`;
    isDrawing = true;
  });
  return path;
}

function Track({
  asset,
  from,
  at,
  isSelected,
  onSelect,
}: {
  asset: Asset;
  from: number;
  at: number;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const { workspace, minute, personOf } = useApp();
  const span = minute - from;
  const path = useMemo(() => linePath(asset, from, minute), [asset, from, minute]);
  const runs = useMemo(() => runsOf(asset, from + 1, minute), [asset, from, minute]);
  const x = (value: number) => `${((value - from) / span) * 100}%`;
  const health = healthAt(asset, at);
  /** The parts of outages in which somebody worked on them. */
  const taken = workspace.incidents.flatMap(({ assetId, openedAt, acknowledged }) => {
    if (assetId !== asset.id || !acknowledged) return [];
    const run = runs.find(
      ({ outcome, from: start, to }) =>
        outcome === 'failure' && to >= acknowledged.at && start <= Math.max(openedAt, from + 1),
    );
    return run ? [{ ...acknowledged, end: run.to }] : [];
  });
  const incident = workspace.incidents.find(
    ({ assetId, openedAt, resolved }) => assetId === asset.id && openedAt <= minute && !resolved,
  );
  return (
    <li className="wl-row wl-track group border-b" data-selected={isSelected || undefined}>
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={onSelect}
        className="flex min-w-0 items-center gap-2.5 py-1 pr-2 pl-4 text-left sm:pl-6"
      >
        <HealthIcon health={health} isQuiet />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{asset.name}</span>
          <span className="type-caption block truncate text-muted-foreground max-sm:hidden">
            {personOf(asset.ownerId)?.name ?? 'No owner'}
          </span>
        </span>
      </button>
      <div aria-hidden="true" className="wl-lane relative" style={{ height: TRACK_HEIGHT }}>
        <svg
          viewBox={`0 0 100 ${TRACK_HEIGHT}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
        >
          <path
            d={path}
            fill="none"
            strokeWidth="1.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className="stroke-foreground/70"
          />
        </svg>
        {runs
          .filter(({ outcome }) => outcome !== 'success')
          .map((run) => (
            <span
              key={run.from}
              style={{ left: x(run.from - 1), width: x(from + run.to - run.from + 1) }}
              className={cn(
                'absolute top-2 bottom-2 min-w-[3px]',
                run.outcome === 'failure'
                  ? 'rounded-xs bg-status-critical'
                  : 'border-y border-dashed border-status-unknown bg-status-unknown-background',
              )}
            />
          ))}
        {taken.map(({ at: takenAt, by, end }) => (
          <Fragment key={takenAt}>
            {/* Lighter from here, because somebody works on it. */}
            <span
              style={{
                left: x(Math.max(takenAt, from)),
                width: x(from + end - Math.max(takenAt, from)),
              }}
              className="absolute top-2 bottom-2 rounded-r-xs border border-l-0 border-status-critical bg-status-critical-background"
            />
            {takenAt > from && (end - takenAt) / span > 0.04 && (
              <Marker x={x(takenAt)} name={personOf(by)?.name} />
            )}
          </Fragment>
        ))}
      </div>
      <div className="wl-state flex items-center justify-end gap-2 pr-4 text-right sm:pr-6">
        {incident && at === minute && phaseOf(incident, asset, minute) !== 'working' ? (
          <span className="relative z-20">
            <IncidentAction incident={incident} />
          </span>
        ) : (
          <span className="type-small tabular-nums">{describeHealth(asset, at)}</span>
        )}
      </div>
    </li>
  );
}
/** Who took the outage, at the time when they did. */
function Marker({ x, name }: { x: string; name: string | undefined }) {
  return (
    <span
      style={{ left: x }}
      className="absolute top-1/2 z-10 inline-flex size-5 -translate-1/2 items-center justify-center rounded-full border-2 border-background bg-foreground text-[0.5rem] font-bold text-background"
    >
      {name
        ?.split(' ')
        .map((word) => word[0])
        .join('')}
    </span>
  );
}

/** The line through all services. It covers the tracks, so that it can be taken anywhere. */
function Cursor({
  offset,
  span,
  at,
  onChange,
}: {
  offset: number;
  span: number;
  at: number;
  onChange: (offset: number) => void;
}) {
  const start = useRef<{ x: number; hasMoved: boolean }>(undefined);
  const read = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const part = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    // The last pixels are now, so that it is easy to return.
    onChange(part > 0.992 ? 0 : Math.round((1 - part) * span));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const by = event.shiftKey ? 10 : 1;
    const next = {
      ArrowLeft: offset + by,
      ArrowRight: offset - by,
      PageDown: offset + 30,
      PageUp: offset - 30,
      Home: span,
      End: 0,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(Math.max(0, Math.min(span, next)));
  };
  return (
    <div
      className="wl-cursor absolute inset-y-0 touch-pan-y"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        start.current = { x: event.clientX, hasMoved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const state = start.current;
        if (!state) return;
        if (!state.hasMoved && Math.abs(event.clientX - state.x) < 3) return;
        state.hasMoved = true;
        read(event);
      }}
      onPointerUp={(event) => {
        if (start.current && !start.current.hasMoved) read(event);
        start.current = undefined;
      }}
      onPointerCancel={() => (start.current = undefined)}
    >
      <div
        className="wl-line pointer-events-none absolute inset-y-0 w-px bg-brand"
        style={{ left: `${(1 - offset / span) * 100}%` }}
        data-now={offset === 0 || undefined}
      >
        <div
          role="slider"
          tabIndex={0}
          aria-label="Time"
          aria-valuemin={-span}
          aria-valuemax={0}
          aria-valuenow={-offset}
          aria-valuetext={offset === 0 ? `Now, ${clock(at)}` : moment(at)}
          onKeyDown={onKeyDown}
          style={{ '--part': 1 - offset / span } as CSSProperties}
          className="wl-handle type-caption pointer-events-auto before:absolute before:-inset-2.5 sticky top-1 z-30 inline-flex h-6 cursor-ew-resize items-center rounded-full bg-primary px-2 font-medium text-primary-foreground tabular-nums"
        >
          {clock(at)}
        </div>
      </div>
    </div>
  );
}

/** What happened until the line, and faded what came after it. */
function Journal({ at, onMove }: { at: number; onMove: (minute: number) => void }) {
  const { workspace, minute } = useApp();
  const entries = feedOf(workspace, minute).slice(0, 24);
  return (
    <section className="px-4 py-5 sm:px-5">
      <h2 className="type-h4">What happened</h2>
      <ol className="mt-3">
        {entries.map((entry) => (
          <li key={entry.id} className="group/entry relative grid grid-cols-[3.5rem_1fr] gap-x-3">
            <span className="type-caption pt-2 text-muted-foreground tabular-nums">
              {moment(entry.at)}
            </span>
            <button
              type="button"
              title="Move the line to this time"
              onClick={() => onMove(entry.at)}
              className={cn(
                'type-small relative -mr-2 border-l-2 py-1.5 pr-2 pl-4 text-left transition-[color,border-color,background-color] hover:bg-accent',
                entry.at > at
                  ? 'border-dashed border-border text-muted-foreground'
                  : 'border-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-3 -left-[6px] size-2.5 rounded-full border-2 border-surface transition-colors',
                  entry.at > at
                    ? 'bg-input'
                    : entry.tone === 'critical'
                      ? 'bg-status-critical'
                      : 'bg-foreground',
                )}
              />
              {entry.text}
            </button>
          </li>
        ))}
      </ol>
      {entries.length === 0 && (
        <p className="type-small mt-2 text-muted-foreground">Nothing yet.</p>
      )}
    </section>
  );
}

/** The four moments of an incident on one line, in proportion to the time between them. */
function Journey({ incident, asset }: { incident: Incident; asset: Asset }) {
  const { minute } = useApp();
  const { openedAt, acknowledged, resolved } = incident;
  const recovered = recoveredAt(incident, asset, minute);
  const end = resolved?.at ?? minute;
  const total = Math.max(end - openedAt, 1);
  const x = (at: number) => ((at - openedAt) / total) * 100;
  const parts = [
    {
      from: openedAt,
      to: acknowledged?.at ?? end,
      // Color is for what is still going on.
      className: resolved ? 'bg-foreground/70' : 'bg-status-critical',
    },
    acknowledged && {
      from: acknowledged.at,
      to: recovered ?? end,
      className: resolved ? 'bg-foreground/40' : 'bg-status-warning',
    },
    recovered !== undefined && {
      from: recovered,
      to: end,
      className: resolved ? 'bg-foreground/15' : 'bg-status-operational',
    },
  ].filter((part) => !!part);
  return (
    <span aria-hidden="true" className="relative block h-4">
      {parts.map((part) => (
        <span
          key={part.className}
          style={{ left: `${x(part.from)}%`, width: `${x(part.to) - x(part.from)}%` }}
          className={cn('absolute top-1.5 h-1', part.className)}
        />
      ))}
      {[openedAt, acknowledged?.at, recovered, resolved?.at].map(
        (at, index) =>
          at !== undefined && (
            <span
              key={index}
              style={{ left: `${x(at)}%` }}
              className="absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 border-foreground bg-background"
            />
          ),
      )}
      {!resolved && (
        <span className="absolute top-1/2 right-0 h-4 w-0.5 -translate-y-1/2 bg-brand" />
      )}
    </span>
  );
}

function Incidents() {
  const { workspace, minute, item, go, personOf } = useApp();
  const rows = workspace.incidents
    .map((incident) => ({
      incident,
      asset: workspace.assets.find(({ id }) => id === incident.assetId),
    }))
    .filter((row): row is { incident: Incident; asset: Asset } => row.asset !== undefined)
    .sort((a, b) => b.incident.openedAt - a.incident.openedAt);
  const isActive = ({ incident }: (typeof rows)[number]) =>
    incidentStateAt(incident, minute) !== 'RESOLVED';
  const open = rows.find(({ incident }) => incident.id === item);
  const groups = [
    { title: 'Active', rows: rows.filter(isActive) },
    { title: 'Resolved', rows: rows.filter((row) => !isActive(row)) },
  ];
  return (
    <Page
      title="Incidents"
      text="From the first failure to the written outcome."
      panel={
        <DetailPanel
          title={open?.asset.name}
          onClose={() => go({ replace: true })}
          className={PANEL}
        >
          {open && <IncidentRecord incident={open.incident} />}
        </DetailPanel>
      }
    >
      {groups.map(({ title, rows: entries }) => (
        <section key={title} className="mb-10">
          <h2 className="type-h4 border-b pb-2">
            {title} <span className="text-muted-foreground tabular-nums">{entries.length}</span>
          </h2>
          <ul>
            {entries.map(({ incident, asset }) => {
              const phase = phaseOf(incident, asset, minute);
              const end = incident.resolved?.at ?? minute;
              return (
                <li key={incident.id} className="relative border-b">
                  <button
                    type="button"
                    aria-current={incident.id === item || undefined}
                    onClick={() => go({ item: incident.id })}
                    className="grid w-full gap-x-6 gap-y-2 px-2 py-3 text-left transition-colors hover:bg-accent/60 aria-[current]:bg-accent md:grid-cols-[minmax(11rem,1fr)_minmax(12rem,2fr)_7.5rem]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{asset.name}</span>
                      <PhaseText phase={phase} className="type-small text-muted-foreground" />
                    </span>
                    <span className="min-w-0 self-center px-1.5">
                      <Journey incident={incident} asset={asset} />
                      <span className="type-caption mt-1 flex justify-between text-muted-foreground tabular-nums">
                        <span>{moment(incident.openedAt)}</span>
                        <span>{incident.resolved ? moment(end) : 'now'}</span>
                      </span>
                    </span>
                    <span className="type-small tabular-nums max-md:flex max-md:gap-2 md:text-right">
                      <span className="block font-medium">{duration(end - incident.openedAt)}</span>
                      <span className="block truncate text-muted-foreground">
                        {incident.acknowledged
                          ? personOf(incident.acknowledged.by)?.name
                          : 'Nobody yet'}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {entries.length === 0 && (
              <li>
                <EmptyNote
                  title={title === 'Active' ? 'No active incidents' : 'No resolved incidents yet'}
                >
                  {title === 'Active'
                    ? 'Three failed checks in a row open one automatically.'
                    : 'Outcomes of earlier incidents collect here.'}
                </EmptyNote>
              </li>
            )}
          </ul>
        </section>
      ))}
    </Page>
  );
}

/** Today is 28 December, a Monday, so the week is the working week. */
const DAYS = [0, 1, 2, 3, 4];
function Week() {
  const { workspace, item, go, me, canWork, personOf, change } = useApp();
  const show = useDialog();
  const [isMine, setMine] = useState(false);
  const visible = workspace.tasks.filter(({ assigneeId }) => !isMine || assigneeId === me.id);
  const columnOf = ({ dueIn, state }: Task): string => {
    if (dueIn === undefined) return 'none';
    if (dueIn < 0) return state === 'DONE' ? '0' : 'late';
    return dueIn > 4 ? 'later' : String(dueIn);
  };
  const order = { IN_PROGRESS: 0, TODO: 1, DONE: 2 };
  const itemsOf = (id: string) =>
    visible
      .filter((task) => columnOf(task) === id)
      .sort((a, b) => order[a.state] - order[b.state] || a.title.localeCompare(b.title));
  const head = (title: string, text: string, count: number, isToday = false) => (
    <div
      className={cn(
        'flex items-baseline gap-1.5 border-t-2 pt-2 pb-3',
        isToday ? 'border-brand' : 'border-border',
      )}
    >
      <h2 className={cn('text-sm font-semibold', isToday && 'text-brand')}>{title}</h2>
      <span className="type-caption text-muted-foreground tabular-nums">{text}</span>
      <span className="type-caption ml-auto text-muted-foreground tabular-nums">
        {count > 0 && count}
      </span>
    </div>
  );
  const late = itemsOf('late');
  const columns = [
    ...(late.length > 0
      ? [
          {
            id: 'late',
            label: 'Late',
            items: late,
            header: head('Late', '', late.length),
          },
        ]
      : []),
    ...DAYS.map((day) => {
      const { weekday, date } = dayOf(day);
      const items = itemsOf(String(day));
      return {
        id: String(day),
        label: `${weekday}, ${date}`,
        items,
        header: head(day === 0 ? 'Today' : weekday, date, items.length, day === 0),
      };
    }),
    {
      id: 'later',
      label: 'Later',
      items: itemsOf('later'),
      header: head('Later', '', itemsOf('later').length),
    },
    {
      id: 'none',
      label: 'No date',
      items: itemsOf('none'),
      header: head('No date', '', itemsOf('none').length),
    },
  ];
  const open = workspace.tasks.find(({ id }) => id === item);
  return (
    <Page
      title="Week"
      text={
        canWork ? (
          <>
            <span className="pointer-coarse:hidden">Drag a task to another day, or open it.</span>
            <span className="pointer-fine:hidden">Open a task to change its day.</span>
          </>
        ) : (
          'What is planned.'
        )
      }
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-pressed={isMine}
            onClick={() => setMine(!isMine)}
            className="aria-pressed:border-foreground aria-pressed:bg-accent"
          >
            Only mine
          </Button>
          {canWork && (
            <Button size="sm" onClick={() => show({ type: 'task', dueIn: 0 })}>
              <Plus aria-hidden="true" />
              New task
            </Button>
          )}
        </div>
      }
      panel={
        <DetailPanel title={open?.title} onClose={() => go({ replace: true })} className={PANEL}>
          {open && <TaskRecord task={open} />}
        </DetailPanel>
      }
    >
      <div className="wl-week gap-x-3 gap-y-6">
        <Board
          columns={columns}
          canDrag={(task) => canWork && task.state !== 'DONE'}
          onMove={(task, column) => {
            if (column === 'late' || column === columnOf(task)) return;
            const dueIn = column === 'none' ? undefined : column === 'later' ? 7 : Number(column);
            change({ type: 'set-due', taskId: task.id, dueIn }, dueLabel(dueIn));
          }}
          columnClassName="wl-day flex min-w-0 flex-col rounded-b-md transition-colors"
          renderItem={(task) => (
            <div
              className="wl-task group/task flex items-start gap-1 rounded-md border bg-card py-2 pr-2 pl-1"
              data-open={task.id === item || undefined}
            >
              <TaskStateButton task={task} />
              <button
                type="button"
                onClick={() => go({ item: task.id })}
                className="min-w-0 flex-1 text-left"
              >
                <span
                  className={cn(
                    'type-small line-clamp-3 text-pretty',
                    task.state === 'DONE' && 'text-muted-foreground line-through',
                  )}
                >
                  {task.title}
                </span>
                <span className="mt-1.5 flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'type-caption',
                      task.kind === 'PRIMARY'
                        ? 'font-medium text-status-critical-foreground'
                        : 'text-muted-foreground',
                    )}
                  >
                    {columnOf(task) === 'late' ? dueLabel(task.dueIn) : TASK_KIND_LABEL[task.kind]}
                  </span>
                  <Face person={personOf(task.assigneeId)} className="size-5" />
                </span>
                <span className="sr-only">
                  Assigned to {personOf(task.assigneeId)?.name ?? 'nobody'}
                </span>
              </button>
            </div>
          )}
          empty={<span className="block h-6" />}
        />
      </div>
    </Page>
  );
}
function TaskStateButton({ task }: { task: Task }) {
  const { canWork } = useApp();
  const icon = <TaskIcon state={task.state} />;
  if (!canWork) return <span className="p-1">{icon}</span>;
  return (
    <TaskStateMenu task={task}>
      <button
        type="button"
        aria-label={`Change the state of ${task.title}`}
        className="-mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-accent pointer-coarse:size-11"
      >
        {icon}
      </button>
    </TaskStateMenu>
  );
}

function SearchField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={({ target }) => onChange(target.value)}
        className="pl-8"
      />
    </div>
  );
}

function Assets() {
  const { workspace, minute, item, go, canManage, personOf } = useApp();
  const show = useDialog();
  const [search, setSearch] = useState('');
  const found = sortedByHealth(workspace.assets, minute).filter(({ name, address }) =>
    `${name} ${address}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const open = workspace.assets.find(({ id }) => id === item);
  return (
    <Page
      title="Assets"
      text={plural(workspace.assets.length, 'asset')}
      actions={
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <SearchField value={search} onChange={setSearch} label="Name or address" />
          {canManage && (
            <Button size="sm" onClick={() => show({ type: 'asset' })}>
              <Plus aria-hidden="true" />
              Add an asset
            </Button>
          )}
        </div>
      }
      panel={
        <DetailPanel title={open?.name} onClose={() => go({ replace: true })} className={PANEL}>
          {open && <AssetRecord asset={open} />}
        </DetailPanel>
      }
    >
      <table className="wl-table type-small w-full">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">State</th>
            <th scope="col" className="max-md:hidden">
              Last 24 hours
            </th>
            <th scope="col" className="max-lg:hidden">
              Address
            </th>
            <th scope="col" className="max-sm:hidden">
              Owner
            </th>
          </tr>
        </thead>
        <tbody>
          {found.map((asset) => {
            const available = availability(asset, minute);
            return (
              <tr key={asset.id} data-open={asset.id === item || undefined}>
                <td>
                  <button
                    type="button"
                    className="wl-row-button font-medium"
                    onClick={() => go({ item: asset.id })}
                  >
                    {asset.name}
                    <span className="block font-normal text-muted-foreground">
                      {KINDS[asset.kind].one}
                    </span>
                  </button>
                </td>
                <td>
                  <HealthText health={healthAt(asset, minute)} isQuiet />
                </td>
                <td className="w-48 max-md:hidden">
                  {asset.monitor && available !== undefined ? (
                    <span className="grid grid-cols-[1fr_3.5rem] items-center gap-3 tabular-nums">
                      <DayStrip asset={asset} minute={minute} />
                      {available.toFixed(1)}%
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      {asset.monitor ? 'No results yet' : 'Not checked'}
                    </span>
                  )}
                </td>
                <td className="text-muted-foreground max-lg:hidden">{asset.address}</td>
                <td className="max-sm:hidden">
                  <span className="flex items-center gap-2">
                    <Face person={personOf(asset.ownerId)} className="size-5" />
                    <span className="truncate">{personOf(asset.ownerId)?.name ?? 'No owner'}</span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {found.length === 0 && (
        <EmptyNote title={search ? `Nothing matches “${search}”` : 'No assets yet'}>
          {search
            ? 'Search for a name or an address.'
            : 'Add the services, servers and devices that your team looks after.'}
        </EmptyNote>
      )}
    </Page>
  );
}
function DayStrip({ asset, minute }: { asset: Asset; minute: number }) {
  const from = minute - 1439;
  const runs = useMemo(() => runsOf(asset, from, minute), [asset, from, minute]);
  return (
    <span aria-hidden="true" className="relative block h-3">
      {runs.map((run) => (
        <span
          key={run.from}
          style={{
            left: `${((run.from - from) / 1440) * 100}%`,
            width: `${((run.to - run.from + 1) / 1440) * 100}%`,
          }}
          className={cn(
            'absolute',
            run.outcome === 'success' && 'top-[5px] h-0.5 bg-foreground/50',
            run.outcome === 'failure' && 'inset-y-0 min-w-0.5 bg-status-critical',
            run.outcome === 'missing' && 'top-[5px] h-0.5 bg-status-unknown-border',
          )}
        />
      ))}
    </span>
  );
}

function Members() {
  const { workspace, item, go, canManage, me } = useApp();
  const show = useDialog();
  const canEdit = useCanEditMember();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<string>();
  const found = workspace.members.filter(
    (member) =>
      (!role || member.role === role) &&
      `${member.name} ${canManage ? member.email : ''}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const open = workspace.members.find(({ id }) => id === item);
  return (
    <Page
      title="Members"
      text={plural(workspace.members.length, 'person', 'people')}
      actions={
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <SearchField
            value={search}
            onChange={setSearch}
            label={canManage ? 'Name or email' : 'Name'}
          />
          {canManage && (
            <Button size="sm" onClick={() => show({ type: 'invite' })}>
              <Plus aria-hidden="true" />
              Invite
            </Button>
          )}
        </div>
      }
      panel={
        <DetailPanel title={open?.name} onClose={() => go({ replace: true })} className={PANEL}>
          {open && <MemberRecord member={open} />}
        </DetailPanel>
      }
    >
      <div role="group" aria-label="Role" className="mb-3 flex flex-wrap gap-1.5">
        {[undefined, ...ROLES].map((entry) => (
          <button
            key={entry?.id ?? 'all'}
            type="button"
            aria-pressed={role === entry?.id}
            onClick={() => setRole(entry?.id)}
            className="type-small h-8 rounded-full border px-3 text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-foreground aria-pressed:text-foreground pointer-coarse:h-11"
          >
            {entry?.label ?? 'All'}{' '}
            <span className="tabular-nums">
              {entry
                ? workspace.members.filter((member) => member.role === entry.id).length
                : workspace.members.length}
            </span>
          </button>
        ))}
      </div>
      <table className="wl-table type-small w-full">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Role</th>
            <th scope="col" className="max-md:hidden">
              Open tasks
            </th>
            <th scope="col" className="max-md:hidden">
              Looks after
            </th>
            <th scope="col" className="max-lg:hidden">
              Since
            </th>
          </tr>
        </thead>
        <tbody>
          {found.map((member) => (
            <tr key={member.id} data-open={member.id === item || undefined}>
              <td>
                <button
                  type="button"
                  className="wl-row-button flex items-center gap-3"
                  onClick={() => go({ item: member.id })}
                >
                  <Face person={member} className="size-8 text-xs" />
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {member.name}
                      {member.id === me.id && (
                        <span className="font-normal text-muted-foreground"> (you)</span>
                      )}
                    </span>
                    {canManage && (
                      <span className="block truncate text-muted-foreground max-sm:hidden">
                        {member.email}
                      </span>
                    )}
                  </span>
                </button>
              </td>
              <td>
                {canEdit(member) ? (
                  <RoleMenu member={member}>
                    <button
                      type="button"
                      className="relative z-10 -ml-2 inline-flex h-8 items-center gap-1.5 rounded-md px-2 hover:bg-accent pointer-coarse:h-11"
                    >
                      {roleLabel(member.role)}
                      <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
                      <span className="sr-only">Change the role of {member.name}</span>
                    </button>
                  </RoleMenu>
                ) : (
                  roleLabel(member.role)
                )}
              </td>
              <td className="tabular-nums max-md:hidden">
                {member.role === 'VIEWER' ? (
                  <span className="text-muted-foreground">None</span>
                ) : (
                  workOf(workspace.tasks, member.id).length
                )}
              </td>
              <td className="tabular-nums max-md:hidden">
                {plural(
                  workspace.assets.filter(({ ownerId }) => ownerId === member.id).length,
                  'asset',
                )}
              </td>
              <td className="text-muted-foreground max-lg:hidden">{monthYear(member.joinedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {found.length === 0 && (
        <EmptyNote
          title="Nobody matches"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch('');
                setRole(undefined);
              }}
            >
              Show everybody
            </Button>
          }
        />
      )}
      <Invitations className="mt-10 max-w-3xl" />
    </Page>
  );
}

function NewWorkspace() {
  const { world, dispatch, go, workspaces, minute } = useApp();
  const form = useWorkspaceForm();
  const isFirst = workspaces.length === 0;
  const steps = [
    { title: 'Next: add a service', text: 'An address that should always answer.' },
    { title: 'A minute later: the first result', text: 'From then on, every minute.' },
    { title: 'When something fails: an incident', text: 'With a task for the person in charge.' },
  ];
  return (
    <main id="content" tabIndex={-1} className="flex-1 overflow-y-auto outline-none">
      <div className="mx-auto grid max-w-5xl gap-x-16 gap-y-10 px-4 py-10 sm:px-8 lg:grid-cols-[1fr_19rem] lg:py-16">
        <div className="relative border-l-2 border-foreground pl-6 sm:pl-10">
          <span className="absolute top-2 -left-[7px] size-3 rounded-full bg-brand" />
          <p className="type-small text-brand tabular-nums">Now, {clock(minute)}</p>
          <h1 className="type-h1 text-balance">
            {isFirst ? 'Create your first workspace' : 'Create a workspace'}
          </h1>
          <p className="type-body mt-2 max-w-[46ch] text-pretty text-muted-foreground">
            A workspace holds the services, people and work of one team. You will be its owner.
          </p>
          <form noValidate onSubmit={form.submit} className="mt-6 max-w-md">
            <label htmlFor="new-name" className="type-label">
              Name
            </label>
            <Input
              id="new-name"
              autoComplete="organization"
              placeholder="Harbor Logistics"
              value={form.name}
              aria-invalid={!!form.error}
              aria-describedby="new-name-hint"
              onChange={({ target }) => form.setName(target.value)}
              className="mt-1.5 h-11"
            />
            <p
              id="new-name-hint"
              role={form.error ? 'alert' : undefined}
              className={cn(
                'type-small mt-1.5 min-h-5',
                form.error ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {form.error ?? 'You can change it later.'}
            </p>
            <div className="mt-4 flex gap-2">
              <Button type="submit" size="lg" aria-disabled={form.isPending}>
                {form.isPending && <Spinner />}
                {form.isPending ? 'Creating' : 'Create workspace'}
              </Button>
              {!isFirst && (
                <Button
                  type="button"
                  size="lg"
                  variant="ghost"
                  onClick={() => go({ screen: 'overview' })}
                >
                  Cancel
                </Button>
              )}
            </div>
          </form>
          <ol className="mt-10 grid gap-6">
            {steps.map(({ title, text }) => (
              <li key={title} className="relative">
                <span className="absolute top-1.5 -left-[31px] size-3 rounded-full border-2 border-input bg-background sm:-left-[47px]" />
                <h2 className="type-h4">{title}</h2>
                <p className="type-small text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </div>
        {world.received.length > 0 && (
          <aside aria-label="Invitations" className="lg:pt-6">
            <h2 className="type-h4">You are invited</h2>
            {world.received.map(({ workspace, from }) => (
              <div key={workspace.id} className="mt-3 border-t pt-4">
                <p className="font-medium">{workspace.name}</p>
                <p className="type-small text-muted-foreground">
                  {from} invites you as {roleLabel(workspace.role)}.
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      dispatch({ type: 'answer', workspaceId: workspace.id, accept: true });
                      go({ screen: 'overview', ws: workspace.id });
                    }}
                  >
                    Join
                    <ChevronRight aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      dispatch({ type: 'answer', workspaceId: workspace.id, accept: false })
                    }
                  >
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </aside>
        )}
      </div>
    </main>
  );
}
