import {
  ChevronDown,
  CircleAlert,
  LayoutGrid,
  type LucideIcon,
  Plus,
  Search,
  Settings,
  SquareCheck,
  Users,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { useDialog, useWorkspaceForm } from './shared/dialogs';
import { Flip } from './shared/flip';
import {
  AccountMenu,
  BellIcon,
  Notifications,
  TaskStateMenu,
  useUnread,
  workOf,
} from './shared/menus';
import {
  activeIncident,
  type Asset,
  checkAt,
  describeHealth,
  dueLabel,
  duration,
  HEALTH_LABEL,
  HEALTH_ORDER,
  headline,
  healthAt,
  type Incident,
  KINDS,
  type Member,
  moment,
  phaseOf,
  plural,
  roleLabel,
  ROLES,
  sortedByHealth,
  summaryOf,
  type Task,
  TASK_KIND_LABEL,
  type Workspace,
} from './shared/model';
import {
  EmptyNote,
  Face,
  HealthIcon,
  KIND_ICON,
  PhaseText,
  ResponseChart,
  TaskIcon,
} from './shared/parts';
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

const PAGES: { screen: Screen; label: string; Icon: LucideIcon }[] = [
  { screen: 'overview', label: 'Plan', Icon: LayoutGrid },
  { screen: 'incidents', label: 'Incidents', Icon: CircleAlert },
  { screen: 'tasks', label: 'Tasks', Icon: SquareCheck },
  { screen: 'members', label: 'People', Icon: Users },
  { screen: 'settings', label: 'Settings', Icon: Settings },
];

/** All assets on one plan. A lens arranges the same plan by another question. */
export function Groundplan() {
  return (
    <ConceptFrame>
      {(layers) => (
        <div className="gp-canvas flex h-(--app-height) max-md:flex-col-reverse">
          <Rail layers={layers} />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <Header layers={layers} />
            <Content />
          </div>
        </div>
      )}
    </ConceptFrame>
  );
}

const RAIL_BUTTON =
  'gp-rail-button relative flex w-full flex-col items-center justify-center gap-1 text-[0.6875rem] text-muted-foreground md:[@media(height<32rem)]:text-[0px] transition-colors hover:text-foreground aria-[current]:font-medium aria-[current]:text-foreground data-[state=open]:text-foreground';

function Rail({ layers }: { layers: Layers }) {
  const { workspace, minute, screen, go, hasWorkspace, me } = useApp();
  const active = summaryOf(workspace, minute).active;
  const unread = useUnread();
  return (
    <div className="gp-rail flex shrink-0 bg-background max-md:border-t max-md:pb-[env(safe-area-inset-bottom)] md:w-[4.75rem] md:flex-col md:border-r md:py-3 md:[@media(height<32rem)]:py-1">
      <NodewatchLogo
        variant="mark"
        width={26}
        className="mx-auto mb-3 max-md:hidden [@media(height<32rem)]:hidden"
      />
      {hasWorkspace && (
        <nav aria-label="Main" className="contents">
          {PAGES.map(({ screen: page, label, Icon }) => (
            <button
              key={page}
              type="button"
              aria-current={
                screen === page || (page === 'overview' && screen === 'assets') ? 'page' : undefined
              }
              onClick={() => go({ screen: page })}
              className={RAIL_BUTTON}
            >
              <span className="relative">
                <Icon aria-hidden="true" className="size-5" />
                {page === 'incidents' && active > 0 && (
                  <span className="absolute -top-1.5 left-3 min-w-4 rounded-full bg-primary px-1 text-center text-[0.625rem] leading-4 font-semibold text-primary-foreground tabular-nums">
                    {active}
                  </span>
                )}
              </span>
              {label}
            </button>
          ))}
        </nav>
      )}
      <div className="mt-auto max-md:hidden">
        <button type="button" onClick={layers.openPalette} className={RAIL_BUTTON}>
          <Search aria-hidden="true" className="size-5" />
          Search
        </button>
        {hasWorkspace && (
          <Notifications side="right">
            <button type="button" className={RAIL_BUTTON}>
              <BellIcon count={unread} />
              Updates
              <span className="sr-only">, {unread} unread</span>
            </button>
          </Notifications>
        )}
        <AccountMenu side="right">
          <button type="button" className={RAIL_BUTTON}>
            <Face person={me} className="size-7" />
            <span className="sr-only">Account and theme</span>
          </button>
        </AccountMenu>
      </div>
    </div>
  );
}

/** A workspace as squares, one for each asset, in the same order as on its plan. */
function MiniPlan({ workspace, minute }: { workspace: Workspace; minute: number }) {
  return (
    <span aria-hidden="true" className="flex w-24 shrink-0 flex-wrap content-start gap-[3px]">
      {sortedByHealth(workspace.assets, minute).map((asset) => {
        const health = healthAt(asset, minute);
        return (
          <span
            key={asset.id}
            className={cn(
              'size-2.5 border',
              health === 'DOWN' && 'border-status-critical bg-status-critical',
              health === 'DEGRADED' && 'border-status-warning bg-status-warning',
              health === 'UNKNOWN' && 'border-dashed border-status-unknown',
              health === 'HEALTHY' && 'border-foreground/40 bg-foreground/25',
              health === 'NONE' && 'border-input',
            )}
          />
        );
      })}
    </span>
  );
}

function Header({ layers }: { layers: Layers }) {
  const { workspace, minute, hasWorkspace, me } = useApp();
  const unread = useUnread();
  const small = 'inline-flex size-11 items-center justify-center rounded-md active:bg-accent';
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 px-3 md:px-5">
      <NodewatchLogo variant="mark" width={22} className="ml-1 md:hidden" />
      <WorkspaceMenu
        layers={layers}
        className="w-[26rem]"
        renderWorkspace={(entry, isOpen) => (
          <span className="flex w-full items-center gap-4 py-1">
            <span className="min-w-0 flex-1">
              <span className={cn('block truncate', isOpen ? 'font-semibold' : 'font-medium')}>
                {entry.name}
              </span>
              <span className="type-caption block text-muted-foreground">
                {roleLabel(entry.role)}, {plural(entry.members.length, 'person', 'people')}
              </span>
              <span className="type-caption block truncate text-muted-foreground">
                {headline(entry, minute)}
              </span>
            </span>
            <MiniPlan workspace={entry} minute={minute} />
          </span>
        )}
      >
        <button
          type="button"
          className="-ml-2 flex h-9 min-w-0 items-center gap-2 rounded-md px-2 transition-colors hover:bg-foreground/5 data-[state=open]:bg-foreground/5 pointer-coarse:h-11"
        >
          <span className="truncate font-semibold">
            {hasWorkspace ? workspace.name : 'No workspace yet'}
          </span>
          {hasWorkspace && (
            <span className="type-small text-muted-foreground max-sm:hidden">
              {roleLabel(workspace.role)}
            </span>
          )}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span className="sr-only">Switch workspace</span>
        </button>
      </WorkspaceMenu>
      <span className="ml-auto flex md:hidden">
        <button type="button" aria-label="Search" className={small} onClick={layers.openPalette}>
          <Search aria-hidden="true" className="size-4" />
        </button>
        {hasWorkspace && (
          <Notifications>
            <button type="button" aria-label={`Notifications, ${unread} unread`} className={small}>
              <BellIcon count={unread} />
            </button>
          </Notifications>
        )}
        <AccountMenu>
          <button type="button" aria-label="Account and theme" className={small}>
            <Face person={me} className="size-7" />
          </button>
        </AccountMenu>
      </span>
    </header>
  );
}

function Content() {
  const { screen, hasWorkspace, workspace } = useApp();
  if (!hasWorkspace || screen === 'new-workspace') return <NewPlan />;
  const pages: Record<Exclude<Screen, 'new-workspace'>, ReactNode> = {
    overview: <Plan key={`${workspace.id} health`} initial="health" />,
    assets: <Plan key={`${workspace.id} kind`} initial="kind" />,
    incidents: <Incidents />,
    tasks: <Tasks />,
    members: <People />,
    settings: (
      <Page title="Settings">
        <div className="gp-room max-w-4xl px-5">
          <SettingsContent key={workspace.id + workspace.name} />
        </div>
      </Page>
    ),
  };
  return pages[screen];
}

const PANEL = 'gp-inspector w-[23rem] shrink-0 border-l bg-background p-5';
function Page({
  title,
  text,
  actions,
  children,
  panel,
}: {
  title: ReactNode;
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
        className="min-w-0 flex-1 overflow-y-auto px-3 pb-12 outline-none md:px-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-1 pb-4">
          <div className="min-w-0">
            <h1 className="type-h2 text-balance">{title}</h1>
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

type Lens = 'health' | 'speed' | 'owner' | 'kind';
const LENSES: { id: Lens; label: string; question: string }[] = [
  { id: 'health', label: 'Health', question: 'What is broken?' },
  { id: 'speed', label: 'Speed', question: 'What answers more slowly than usual?' },
  { id: 'owner', label: 'Owner', question: 'Who looks after what?' },
  { id: 'kind', label: 'Kind', question: 'What do we have?' },
];
interface Room {
  id: string;
  title: string;
  person?: Member | undefined;
  assets: Asset[];
}

/** How many times slower than usual the last results were. */
function slowdown(asset: Asset, minute: number): number | undefined {
  if (!asset.monitor) return undefined;
  const results = [0, 1, 2]
    .map((back) => checkAt(asset, minute - back).ms)
    .filter((ms) => ms !== undefined);
  if (checkAt(asset, minute).outcome !== 'success' || results.length === 0) return undefined;
  return results.reduce((sum, ms) => sum + ms, 0) / results.length / asset.monitor.base;
}

function roomsOf(workspace: Workspace, lens: Lens, minute: number): Room[] {
  const assets = [...workspace.assets].sort((a, b) => a.name.localeCompare(b.name));
  const rooms: Room[] =
    lens === 'health'
      ? HEALTH_ORDER.map((health) => ({
          id: health,
          title: HEALTH_LABEL[health],
          assets: assets.filter((asset) => healthAt(asset, minute) === health),
        }))
      : lens === 'kind'
        ? Object.entries(KINDS).map(([kind, { many }]) => ({
            id: kind,
            title: many,
            assets: assets.filter((asset) => asset.kind === kind),
          }))
        : lens === 'owner'
          ? [
              {
                id: 'nobody',
                title: 'No owner',
                assets: assets.filter(({ ownerId }) => !ownerId),
              },
              ...workspace.members.map((member) => ({
                id: member.id,
                title: member.name,
                person: member,
                assets: assets.filter(({ ownerId }) => ownerId === member.id),
              })),
            ]
          : (() => {
              const speeds = new Map(assets.map((asset) => [asset, slowdown(asset, minute)]));
              const pick = (test: (speed: number | undefined, asset: Asset) => boolean) =>
                assets.filter((asset) => test(speeds.get(asset), asset));
              return [
                {
                  id: 'slow',
                  title: 'Slower than usual',
                  assets: pick((speed) => speed !== undefined && speed >= 1.5),
                },
                {
                  id: 'usual',
                  title: 'As usual',
                  assets: pick((speed) => speed !== undefined && speed < 1.5),
                },
                {
                  id: 'silent',
                  title: 'No answer',
                  assets: pick((speed, { monitor }) => speed === undefined && !!monitor),
                },
                { id: 'none', title: 'Not monitored', assets: pick((_, { monitor }) => !monitor) },
              ];
            })();
  return rooms.filter((room) => room.assets.length > 0);
}

function Plan({ initial }: { initial: Lens }) {
  const { workspace, minute, item, go, canManage } = useApp();
  const show = useDialog();
  const [lens, setLens] = useState(initial);
  const [search, setSearch] = useState('');
  const rooms = roomsOf(workspace, lens, minute);
  const selected = workspace.assets.find(({ id }) => id === item);
  const text = search.trim().toLowerCase();
  const isFound = ({ name, address }: Asset) =>
    !text || `${name} ${address}`.toLowerCase().includes(text);
  const matches = workspace.assets.filter(isFound).length;
  useShortcuts({
    '1': () => setLens('health'),
    '2': () => setLens('speed'),
    '3': () => setLens('owner'),
    '4': () => setLens('kind'),
  });

  if (workspace.assets.length === 0) {
    return (
      <Page title="An empty plan">
        <div className="gp-plan">
          {['Services', 'Servers', 'Network devices', 'Computers'].map((title, index) => (
            <section key={title} className="gp-room min-h-40 p-4" style={{ flex: '1 1 16rem' }}>
              <h2 className="type-label text-muted-foreground">{title}</h2>
              {index === 0 && (
                <div className="mt-3">
                  <p className="type-small mb-3 max-w-[34ch] text-pretty">
                    Start with the service that must never fail unnoticed. It is checked every
                    minute.
                  </p>
                  {canManage && (
                    <Button onClick={() => show({ type: 'asset' })}>
                      <Plus aria-hidden="true" />
                      Add a service
                    </Button>
                  )}
                </div>
              )}
            </section>
          ))}
        </div>
      </Page>
    );
  }
  return (
    <Page
      title={<span aria-live="polite">{headline(workspace, minute)}</span>}
      text={
        text ? `${plural(matches, 'asset')} found` : LENSES.find(({ id }) => id === lens)?.question
      }
      actions={
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <Input
            type="search"
            aria-label="Find on the plan"
            placeholder="Find on the plan"
            value={search}
            onChange={({ target }) => setSearch(target.value)}
            className="min-w-0 flex-1 bg-background sm:w-44 sm:flex-none"
          />
          <div
            role="group"
            aria-label="Lens"
            className="flex border border-foreground bg-background max-sm:order-last max-sm:w-full"
          >
            {LENSES.map(({ id, label }, index) => (
              <button
                key={id}
                type="button"
                aria-pressed={lens === id}
                title={`Key ${index + 1}`}
                onClick={() => setLens(id)}
                className="type-small h-8 flex-1 px-3 transition-colors not-first:border-l not-first:border-foreground hover:bg-accent aria-pressed:bg-foreground aria-pressed:font-medium aria-pressed:text-background pointer-coarse:h-11"
              >
                {label}
              </button>
            ))}
          </div>
          {canManage && (
            <Button size="sm" variant="outline" onClick={() => show({ type: 'asset' })}>
              <Plus aria-hidden="true" />
              <span>
                Add<span className="max-sm:sr-only"> an asset</span>
              </span>
            </Button>
          )}
        </div>
      }
      panel={
        <DetailPanel title={selected?.name} onClose={() => go({ replace: true })} className={PANEL}>
          {selected && <AssetRecord key={selected.id} asset={selected} />}
        </DetailPanel>
      }
    >
      <Flip
        className="gp-plan"
        watch={`${lens} ${rooms.map(({ id, assets }) => `${id}:${assets.map((asset) => asset.id).join()}`).join('|')}`}
      >
        {rooms.map((room) => (
          <section
            key={room.id}
            aria-label={room.title}
            className="gp-room p-3"
            style={{
              flex: `${Math.min(room.assets.length, 6)} 1 ${room.assets.length > 1 ? 22 : 12}rem`,
            }}
          >
            <h2 className="type-label flex items-center gap-2 pb-2.5">
              {room.person && <Face person={room.person} className="size-5" />}
              {room.title}
              <span className="font-normal text-muted-foreground tabular-nums">
                {room.assets.length}
              </span>
            </h2>
            <ul className="gp-tiles">
              {room.assets.map((asset) => (
                <Tile
                  key={asset.id}
                  asset={asset}
                  lens={lens}
                  isFaded={!isFound(asset)}
                  isSelected={asset === selected}
                  onSelect={() => go({ item: asset === selected ? undefined : asset.id })}
                />
              ))}
            </ul>
          </section>
        ))}
      </Flip>
    </Page>
  );
}

function Tile({
  asset,
  lens,
  isFaded,
  isSelected,
  onSelect,
}: {
  asset: Asset;
  lens: Lens;
  isFaded: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const { workspace, minute, personOf } = useApp();
  const health = healthAt(asset, minute);
  const Kind = KIND_ICON[asset.kind];
  const incident = activeIncident(workspace, asset.id, minute);
  const speed = slowdown(asset, minute);
  const value =
    lens === 'speed' && speed !== undefined
      ? speed >= 1.5
        ? `${speed.toFixed(1)} times slower`
        : describeHealth(asset, minute)
      : asset.monitor
        ? describeHealth(asset, minute)
        : asset.address;
  return (
    <li data-flip={asset.id} data-kind={asset.monitor ? 'service' : undefined} className="gp-cell">
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={onSelect}
        data-health={health}
        data-slow={(lens === 'speed' && (speed ?? 0) >= 1.5) || undefined}
        data-faded={isFaded || undefined}
        className="gp-tile flex size-full flex-col justify-between gap-1 px-2.5 py-2 text-left"
      >
        <span className="flex w-full items-start gap-1.5">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{asset.name}</span>
          {asset.monitor ? (
            <HealthIcon health={health} isQuiet className="mt-0.5" />
          ) : (
            <Kind aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          )}
        </span>
        <span className="type-caption flex w-full items-end justify-between gap-2 tabular-nums">
          <span className="truncate">
            <span className="sr-only">{HEALTH_LABEL[health]}, </span>
            {value}
          </span>
          {incident && (
            <span className="shrink-0 font-medium">
              {phaseOf(incident, asset, minute) === 'recovered'
                ? 'To resolve'
                : incident.acknowledged
                  ? personOf(incident.acknowledged.by)?.name.split(' ')[0]
                  : 'Nobody yet'}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

function Incidents() {
  const { workspace, minute, item, go, personOf } = useApp();
  const rows = [...workspace.incidents]
    .sort((a, b) => b.openedAt - a.openedAt)
    .flatMap((incident) => {
      const asset = workspace.assets.find(({ id }) => id === incident.assetId);
      return asset ? [{ incident, asset, phase: phaseOf(incident, asset, minute) }] : [];
    });
  const active = rows.filter(({ phase }) => phase !== 'resolved');
  const past = rows.filter(({ phase }) => phase === 'resolved');
  const open = rows.find(({ incident }) => incident.id === item);
  const next: Record<string, string> = {
    open: 'Nobody responds yet',
    recovered: 'Answers again. The outcome is missing',
  };
  const who = (incident: Incident) => personOf(incident.acknowledged?.by)?.name;
  return (
    <Page
      title="Incidents"
      text={
        active.length === 0 ? 'Nothing is broken' : `${plural(active.length, 'place')} to look at`
      }
      panel={
        <DetailPanel
          title={open?.asset.name}
          onClose={() => go({ replace: true })}
          className={PANEL}
        >
          {open && <IncidentRecord key={open.incident.id} incident={open.incident} />}
        </DetailPanel>
      }
    >
      <div className="gp-plan">
        {active.map(({ incident, asset, phase }) => (
          <section
            key={incident.id}
            aria-label={asset.name}
            data-open={incident.id === item || undefined}
            className="gp-room flex flex-col gap-3 p-4"
            style={{ flex: '1 1 21rem' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="type-h4 truncate">
                  <button
                    type="button"
                    className="-my-3 rounded-sm py-3 underline-offset-4 hover:underline"
                    onClick={() => go({ item: incident.id })}
                  >
                    {asset.name}
                  </button>
                </h2>
                <PhaseText phase={phase} className="type-small" />
                <p className="type-small text-muted-foreground">
                  {next[phase] ?? `${who(incident)} works on it`},{' '}
                  {duration(minute - incident.openedAt)}
                </p>
              </div>
              <IncidentAction incident={incident} />
            </div>
            <ResponseChart
              asset={asset}
              minute={minute}
              span={incident.openedAt < minute - 170 ? 240 : 120}
            />
          </section>
        ))}
        {active.length === 0 && (
          <div className="gp-room flex-1 px-5">
            <EmptyNote title="No active incidents">
              Three failed checks in a row open one automatically, with a task for the owner.
            </EmptyNote>
          </div>
        )}
      </div>
      <h2 className="type-h4 mt-8 mb-2">Resolved</h2>
      <ul className="divide-y border-y">
        {past.map(({ incident, asset }) => (
          <li key={incident.id}>
            <button
              type="button"
              aria-current={incident.id === item || undefined}
              onClick={() => go({ item: incident.id })}
              className="type-small grid w-full gap-x-6 gap-y-0.5 px-2 py-3 text-left transition-colors hover:bg-foreground/4 aria-[current]:bg-foreground/6 md:grid-cols-[10rem_9rem_1fr_7rem]"
            >
              <span className="font-medium">{asset.name}</span>
              <span className="text-muted-foreground tabular-nums">
                {moment(incident.openedAt)}
              </span>
              <span className="text-pretty">{incident.resolved?.outcome}</span>
              <span className="text-muted-foreground tabular-nums md:text-right">
                {duration((incident.resolved?.at ?? minute) - incident.openedAt)}
              </span>
            </button>
          </li>
        ))}
        {past.length === 0 && <li className="type-small py-4 text-muted-foreground">None yet.</li>}
      </ul>
    </Page>
  );
}

function Tasks() {
  const { workspace, minute, item, go, me, canWork, personOf } = useApp();
  const show = useDialog();
  const [view, setView] = useState<'open' | 'mine' | 'nobody' | 'done'>('open');
  const tests: Record<typeof view, (task: Task) => boolean> = {
    open: ({ state }) => state !== 'DONE',
    mine: ({ state, assigneeId }) => state !== 'DONE' && assigneeId === me.id,
    nobody: ({ state, assigneeId }) => state !== 'DONE' && !assigneeId,
    done: ({ state }) => state === 'DONE',
  };
  const visible = workspace.tasks.filter(tests[view]);
  const places = [
    ...sortedByHealth(workspace.assets, minute)
      .map((asset) => ({
        id: asset.id,
        asset,
        tasks: visible.filter(({ assetId }) => assetId === asset.id),
      }))
      .filter(({ tasks }) => tasks.length > 0),
    {
      id: 'team',
      asset: undefined,
      tasks: visible.filter(({ assetId }) => !workspace.assets.some(({ id }) => id === assetId)),
    },
  ].filter(({ tasks }) => tasks.length > 0);
  const open = workspace.tasks.find(({ id }) => id === item);
  const labels = { open: 'Open', mine: 'Mine', nobody: 'Unassigned', done: 'Done' };
  return (
    <Page
      title="Tasks"
      text="Work, at the place where it has to be done"
      actions={
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <div
            role="group"
            aria-label="Filter"
            className="flex border border-foreground bg-background max-sm:order-last max-sm:w-full"
          >
            {Object.entries(labels).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => setView(id as typeof view)}
                className="type-small h-8 flex-1 px-3 transition-colors not-first:border-l not-first:border-foreground hover:bg-accent aria-pressed:bg-foreground aria-pressed:font-medium aria-pressed:text-background pointer-coarse:h-11"
              >
                {label}
              </button>
            ))}
          </div>
          {canWork && (
            <Button size="sm" onClick={() => show({ type: 'task' })}>
              <Plus aria-hidden="true" />
              New task
            </Button>
          )}
        </div>
      }
      panel={
        <DetailPanel title={open?.title} onClose={() => go({ replace: true })} className={PANEL}>
          {open && <TaskRecord key={open.id} task={open} />}
        </DetailPanel>
      }
    >
      <div className="gp-places">
        {places.map(({ id, asset, tasks }) => (
          <section key={id} aria-label={asset?.name ?? 'The whole team'} className="gp-place">
            <h2 className="type-small min-w-0 p-3">
              {asset ? (
                <button
                  type="button"
                  onClick={() => go({ screen: 'assets', item: asset.id })}
                  className="-my-1 flex w-full items-start gap-2 py-1 text-left underline-offset-4 hover:underline"
                >
                  <HealthIcon health={healthAt(asset, minute)} isQuiet className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{asset.name}</span>
                    <span className="type-caption block text-muted-foreground tabular-nums">
                      {asset.monitor ? describeHealth(asset, minute) : KINDS[asset.kind].one}
                    </span>
                  </span>
                </button>
              ) : (
                <span className="pl-6 font-medium">The whole team</span>
              )}
            </h2>
            <ul className="divide-y">
              {tasks.map((task) => (
                <li
                  key={task.id}
                  data-open={task.id === item || undefined}
                  className="type-small flex min-h-11 items-center gap-1 px-2 transition-colors hover:bg-accent/60 data-[open]:bg-accent"
                >
                  <TaskStateMenu task={task}>
                    <button
                      type="button"
                      disabled={!canWork}
                      aria-label={`Change the state of ${task.title}`}
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md enabled:hover:bg-accent pointer-coarse:size-11"
                    >
                      <TaskIcon state={task.state} />
                    </button>
                  </TaskStateMenu>
                  <button
                    type="button"
                    onClick={() => go({ item: task.id })}
                    className="grid min-h-11 min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-x-4 py-1.5 text-left sm:grid-cols-[1fr_5rem_7rem_auto]"
                  >
                    <span className="min-w-0 sm:truncate">{task.title}</span>
                    <span className="text-muted-foreground max-sm:hidden">
                      {TASK_KIND_LABEL[task.kind]}
                    </span>
                    <span
                      className={cn(
                        'max-sm:col-start-1 max-sm:text-xs',
                        task.state !== 'DONE' && (task.dueIn ?? 0) < 0
                          ? 'text-destructive'
                          : 'text-muted-foreground',
                      )}
                    >
                      {task.state === 'DONE' ? 'Finished' : dueLabel(task.dueIn)}
                    </span>
                    <span className="max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1">
                      <Face person={personOf(task.assigneeId)} />
                      <span className="sr-only">
                        Assigned to {personOf(task.assigneeId)?.name ?? 'nobody'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {places.length === 0 && (
          <EmptyNote title={view === 'mine' ? 'Nothing for you' : 'Nothing here'} className="px-5">
            Tasks for outages appear on their own. Planned work is added by your team.
          </EmptyNote>
        )}
      </div>
    </Page>
  );
}

function People() {
  const { workspace, minute, item, go, canManage, me } = useApp();
  const show = useDialog();
  const [search, setSearch] = useState('');
  const text = search.trim().toLowerCase();
  const found = workspace.members.filter((member) =>
    `${member.name} ${roleLabel(member.role)} ${canManage ? member.email : ''}`
      .toLowerCase()
      .includes(text),
  );
  const open = workspace.members.find(({ id }) => id === item);
  return (
    <Page
      title="People"
      text={`${plural(workspace.members.length, 'member')}, and what each of them looks after`}
      actions={
        <div className="flex items-center gap-2 max-sm:w-full">
          <Input
            type="search"
            aria-label="Name or role"
            placeholder="Name or role"
            value={search}
            onChange={({ target }) => setSearch(target.value)}
            className="bg-background sm:w-52"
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
          {open && <MemberRecord key={open.id} member={open} />}
        </DetailPanel>
      }
    >
      <div className="gp-places">
        {ROLES.map(({ id: role, label, can }) => {
          const members = found.filter((member) => member.role === role);
          if (members.length === 0) return null;
          return (
            <section key={role} aria-label={label} className="gp-place">
              <div className="p-3">
                <h2 className="type-label">
                  {label}{' '}
                  <span className="font-normal text-muted-foreground tabular-nums">
                    {members.length}
                  </span>
                </h2>
                <p className="type-caption mt-0.5 text-pretty text-muted-foreground">{can}</p>
              </div>
              <ul className="gp-desks">
                {members.map((member) => {
                  const assets = workspace.assets.filter(({ ownerId }) => ownerId === member.id);
                  const load = workOf(workspace.tasks, member.id).length;
                  return (
                    <li key={member.id}>
                      <button
                        type="button"
                        aria-pressed={member === open}
                        onClick={() => go({ item: member.id })}
                        className="gp-desk flex size-full items-start gap-3 p-3 text-left transition-colors hover:bg-accent/60 aria-pressed:bg-accent"
                      >
                        <Face person={member} className="size-8 text-xs" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {member.name}
                            {member.id === me.id && (
                              <span className="font-normal text-muted-foreground"> (you)</span>
                            )}
                          </span>
                          <span className="type-caption block text-muted-foreground tabular-nums">
                            {role === 'VIEWER'
                              ? 'Receives no work'
                              : `${plural(load, 'task')}, ${plural(assets.length, 'asset')}`}
                          </span>
                          {assets.length > 0 && (
                            <span className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5">
                              {assets.map((asset) => (
                                <span
                                  key={asset.id}
                                  className="type-caption inline-flex items-center gap-1"
                                >
                                  <HealthIcon
                                    health={healthAt(asset, minute)}
                                    isQuiet
                                    className="size-3"
                                  />
                                  {asset.name}
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {found.length === 0 && <EmptyNote title="Nobody matches" className="px-5" />}
      </div>
      <Invitations className="mt-8 max-w-3xl" />
    </Page>
  );
}

/** The plan is drawn while the name is typed. */
function NewPlan() {
  const { world, dispatch, go, workspaces } = useApp();
  const form = useWorkspaceForm();
  const isFirst = workspaces.length === 0;
  return (
    <main
      id="content"
      tabIndex={-1}
      className="flex-1 overflow-y-auto px-3 pt-2 pb-12 outline-none md:px-5"
    >
      <div className="gp-plan mx-auto max-w-5xl lg:min-h-[34rem]">
        <section className="gp-room bg-background p-6 sm:p-10" style={{ flex: '3 1 24rem' }}>
          <h1 className="type-h1 text-balance">
            {isFirst ? 'Draw your first plan' : 'Draw a new plan'}
          </h1>
          <p className="type-body mt-2 max-w-[46ch] text-pretty text-muted-foreground">
            A workspace is the plan of one team: its services, its devices and the people who look
            after them. You will be its owner.
          </p>
          <form noValidate onSubmit={form.submit} className="mt-8 max-w-md">
            <label htmlFor="plan-name" className="type-label">
              Name of the workspace
            </label>
            <Input
              id="plan-name"
              autoComplete="organization"
              placeholder="Harbor Logistics"
              value={form.name}
              aria-invalid={!!form.error}
              aria-describedby="plan-hint"
              onChange={({ target }) => form.setName(target.value)}
              className="mt-1.5 h-11"
            />
            <p
              id="plan-hint"
              role={form.error ? 'alert' : undefined}
              className={cn(
                'type-small mt-1.5 min-h-5',
                form.error ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {form.error ?? 'You can change it later.'}
            </p>
            <div className="mt-3 flex gap-2">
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
        </section>
        <div className="flex flex-col max-lg:w-full" style={{ flex: '2 1 18rem' }}>
          {world.received.map(({ workspace, from }) => (
            <section key={workspace.id} className="gp-room bg-background p-6">
              <h2 className="type-h4">{workspace.name}</h2>
              <p className="type-small mt-1 text-pretty text-muted-foreground">
                {from} invites you to this plan as {roleLabel(workspace.role)}.
              </p>
              <div className="mt-4 flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    dispatch({ type: 'answer', workspaceId: workspace.id, accept: true });
                    go({ screen: 'overview', ws: workspace.id });
                  }}
                >
                  Join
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
            </section>
          ))}
          <div
            aria-hidden="true"
            className="gp-room gp-sketch flex min-h-56 flex-1 flex-col justify-between p-6 max-lg:hidden"
          >
            <span className="type-h3 truncate">
              {form.name.trim() || <span className="text-muted-foreground">Your workspace</span>}
            </span>
            <span className="type-small text-muted-foreground">
              Rooms appear when you add services, servers and devices.
            </span>
          </div>
        </div>
      </div>
    </main>
  );
}
