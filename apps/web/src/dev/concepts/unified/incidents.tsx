import { ChartNoAxesGantt, ChartNoAxesColumn, List } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { useShortcuts } from '../shared/use-app';
import { useApp, useMemory } from './app';
import { Axis, DownCount, rangeOf, ticksOf } from './charts';
import { useDialog } from './dialogs';
import { useRows } from './density';
import { VirtualList } from './list';
import {
  answeredAt,
  type Asset,
  clock,
  DAY,
  duration,
  failedAt,
  type Importance,
  IMPORTANCES,
  type Incident,
  moment,
  outageOf,
  plural,
  SEVERITY,
  type Stage,
  stageLabel,
  stageOf,
  STAGES,
} from './model';
import {
  Empty,
  Face,
  Filters,
  HealthIcon,
  PersonChooser,
  Pick,
  SearchField,
  SectionTitle,
  Segmented,
  Severity,
  StageMark,
} from './parts';
import { IncidentRecord } from './records';
import { PageHeader, Split, useFirst, useIsSplit } from './shell';

const VIEWS = [
  { id: 'list', label: 'List', Icon: List },
  { id: 'timeline', label: 'Timeline', Icon: ChartNoAxesGantt },
  { id: 'insights', label: 'Insights', Icon: ChartNoAxesColumn },
] as const;
const SHOW = [
  { id: 'active', label: 'Active' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'all', label: 'All' },
] as const;
const PEOPLE = [
  { id: 'all', label: 'Responsible' },
  { id: 'mine', label: 'Mine' },
  { id: 'nobody', label: 'Nobody' },
] as const;
const SEVERITIES = [
  { id: 'all', label: 'Severity' },
  ...IMPORTANCES.map((id) => ({ id, label: SEVERITY[id] })),
] as const;
const ORDERS = [
  { id: 'longest', label: 'Longest outage' },
  { id: 'severity', label: 'Most severe' },
  { id: 'newest', label: 'Newest first' },
] as const;
const RANK: Record<Importance, number> = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };
const HEADINGS: Record<Stage, string> = {
  OPEN: 'No response yet',
  ACKNOWLEDGED: 'Being worked on',
  RECOVERED: 'Needs an outcome',
  RESOLVED: 'Resolved',
};

type Line = { stage: Stage; items: Incident[] } | { incident: Incident };
const keyOf = (line: Line) => ('stage' in line ? line.stage : line.incident.id);

export function IncidentsPage() {
  const app = useApp();
  const { workspace, view = 'list', go, item, assetOf, responsibleFor, me, now, may, change } = app;
  const show = useDialog();
  const [shown, setShown] = useMemory<(typeof SHOW)[number]['id']>('incidents.show', 'active');
  const [person, setPerson] = useMemory<(typeof PEOPLE)[number]['id']>('incidents.person', 'all');
  const [severity, setSeverity] = useMemory<string>('incidents.severity', 'all');
  const [order, setOrder] = useMemory<(typeof ORDERS)[number]['id']>('incidents.order', 'severity');
  const [search, setSearch] = useMemory('incidents.search', '');
  const [chosen, setChosen] = useState<Set<string>>();

  const { active, open } = useMemo(() => {
    const list = workspace.incidents.filter((incident) => stageOf(incident) !== 'RESOLVED');
    return {
      active: list.length,
      open: list.filter((incident) => stageOf(incident) === 'OPEN').length,
    };
  }, [workspace.incidents]);

  const text = search.trim().toLowerCase();
  const found = workspace.incidents.filter((incident) => {
    const asset = assetOf(incident.assetId);
    const isDone = stageOf(incident) === 'RESOLVED';
    // A link to a resolved incident also has to show it in the list.
    if (incident.id !== item) {
      if (shown === 'active' && isDone) return false;
      if (shown === 'resolved' && !isDone) return false;
    }
    if (severity !== 'all' && asset?.importance !== severity) return false;
    const who = responsibleFor(incident)?.id;
    if (person === 'mine' && who !== me) return false;
    if (person === 'nobody' && who) return false;
    return (
      !text || `${asset?.name} ${incident.problem} ${incident.id}`.toLowerCase().includes(text)
    );
  });
  found.sort((a, b) =>
    // What is over is a history, in which only the date helps.
    order === 'newest' || (a.resolved && b.resolved && order === 'severity')
      ? b.openedAt - a.openedAt
      : order === 'longest'
        ? outageOf(b, now) - outageOf(a, now)
        : RANK[assetOf(a.assetId)?.importance ?? 'NORMAL'] -
            RANK[assetOf(b.assetId)?.importance ?? 'NORMAL'] || a.openedAt - b.openedAt,
  );
  const lines: Line[] = STAGES.flatMap(({ id }) => {
    const items = found.filter((incident) => stageOf(incident) === id);
    return items.length === 0
      ? []
      : [{ stage: id, items }, ...items.map((incident) => ({ incident }))];
  });
  const inOrder = lines.flatMap((line) => ('incident' in line ? [line.incident] : []));
  const isSplit = useIsSplit();
  const first = useFirst(inOrder);
  const current =
    workspace.incidents.find(({ id }) => id === item) ?? (isSplit ? first : undefined);

  const isList = view !== 'timeline' && view !== 'insights';
  const step = (by: number) => () => {
    if (!isList || !current) return;
    const next = inOrder[inOrder.indexOf(current) + by];
    if (next) go({ item: next.id, replace: true });
  };
  useShortcuts({
    j: step(1),
    k: step(-1),
    e: () => {
      if (!isList || !current || !may('incidents:respond')) return;
      const stage = stageOf(current);
      if (stage === 'OPEN') {
        change(
          { type: 'acknowledge', ids: [current.id] },
          `${assetOf(current.assetId)?.name} acknowledged`,
        );
      } else if (stage === 'RECOVERED') show({ type: 'resolve', incident: current });
    },
    a: () => {
      if (isList && current && may('tasks:write') && stageOf(current) !== 'RESOLVED') {
        change({ type: 'assign-incident', id: current.id, to: me }, 'Assigned to you');
      }
    },
  });
  const hasFilter = Boolean(text) || person !== 'all' || severity !== 'all';
  const reset = () => {
    setSearch('');
    setPerson('all');
    setSeverity('all');
  };
  const rows = useRows();
  const heightOf = useCallback(
    (line: Line) => ('stage' in line ? rows.group : rows.incident),
    [rows],
  );
  const picked = [...(chosen ?? [])].filter((id) => found.some((entry) => entry.id === id));

  const row = (line: Line) => {
    if ('stage' in line) {
      const ids = line.items.map(({ id }) => id);
      return (
        <div className="flex h-full items-end justify-between gap-2 px-4 pb-2">
          <h2 className="type-small font-semibold">
            {HEADINGS[line.stage]}{' '}
            <span className="ml-0.5 font-normal text-muted-foreground tabular-nums">
              {line.items.length}
            </span>
          </h2>
          {line.stage === 'OPEN' && ids.length > 1 && !chosen && may('incidents:respond') && (
            <button
              type="button"
              className="type-caption rounded-sm font-medium text-brand hover:underline pointer-coarse:py-2"
              onClick={() =>
                change({ type: 'acknowledge', ids }, `${ids.length} incidents acknowledged`)
              }
            >
              Acknowledge all {ids.length}
            </button>
          )}
        </div>
      );
    }
    const { incident } = line;
    const asset = assetOf(incident.assetId);
    if (!asset) return null;
    const stage = stageOf(incident);
    const who = responsibleFor(incident);
    const isOpen = incident === current;
    return (
      <div className="h-full px-2 pb-0.5">
        <div
          data-current={isOpen ? '' : undefined}
          className="group/row relative flex h-full items-center gap-3 rounded-md px-2.5 transition-colors hover:bg-accent/60 data-current:bg-accent"
        >
          {chosen ? (
            <Checkbox
              aria-label={`Select ${asset.name}`}
              className="relative z-10"
              checked={chosen.has(incident.id)}
              disabled={stage === 'RESOLVED'}
              onCheckedChange={(isOn) => {
                const next = new Set(chosen);
                if (isOn) next.add(incident.id);
                else next.delete(incident.id);
                setChosen(next);
              }}
            />
          ) : (
            <HealthIcon
              health={
                stage === 'RESOLVED'
                  ? 'HEALTHY'
                  : stage === 'RECOVERED'
                    ? 'HEALTHY'
                    : app.conditionOf(asset).health
              }
              isQuiet={stage === 'RESOLVED'}
            />
          )}
          <button
            type="button"
            aria-current={isOpen ? 'true' : undefined}
            onClick={() => go({ item: incident.id, replace: item !== undefined })}
            className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-md"
          >
            <span className="type-small block truncate font-medium">{asset.name}</span>
            <span className="type-caption block truncate text-muted-foreground tabular-nums">
              <span
                className={cn(
                  (stage === 'OPEN' || stage === 'ACKNOWLEDGED') &&
                    'text-status-critical-foreground',
                )}
              >
                {incident.problem}
              </span>
              {asset.importance !== 'NORMAL' && `, ${SEVERITY[asset.importance].toLowerCase()}`}
            </span>
          </button>
          {stage === 'OPEN' && !isOpen && !chosen && may('incidents:respond') && (
            <Button
              size="sm"
              variant="outline"
              className="absolute right-11 z-10 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden"
              aria-label={`Acknowledge ${asset.name}`}
              onClick={() =>
                change({ type: 'acknowledge', ids: [incident.id] }, `${asset.name} acknowledged`)
              }
            >
              Acknowledge
            </Button>
          )}
          <span className="type-small shrink-0 text-right text-muted-foreground tabular-nums">
            {duration(outageOf(incident, now))}
            {stage === 'RESOLVED' && (
              <span className="type-caption block">{moment(incident.openedAt)}</span>
            )}
          </span>
          <Face person={who} />
          <span className="sr-only">
            {who ? `${who.name} is responsible` : 'Nobody is responsible'}
          </span>
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title="Incidents"
        text={active === 0 ? 'None active' : `${active} active, ${open} without a response`}
        views={
          <Segmented
            label="View"
            value={VIEWS.find(({ id }) => id === view)?.id ?? 'list'}
            options={VIEWS}
            onChange={(id) => go({ view: id === 'list' ? undefined : id, item: undefined })}
          />
        }
      >
        {isList && (
          <>
            <SearchField label="Search incidents" value={search} onChange={setSearch} />
            <Segmented label="Which incidents" value={shown} options={SHOW} onChange={setShown} />
            <Filters
              filters={[
                {
                  label: 'Severity',
                  value: severity,
                  options: SEVERITIES,
                  onChange: setSeverity,
                },
                {
                  label: 'Responsible',
                  value: person,
                  options: PEOPLE,
                  onChange: (id) => setPerson(id as typeof person),
                },
              ]}
            />
            <Pick
              label="Sort"
              value={order}
              options={ORDERS}
              onChange={setOrder}
              isFilter={false}
            />
            {may('incidents:respond') && active > 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto"
                aria-pressed={chosen !== undefined}
                onClick={() => setChosen(chosen ? undefined : new Set())}
              >
                {chosen ? 'Stop selecting' : 'Select'}
              </Button>
            )}
          </>
        )}
      </PageHeader>
      {view === 'timeline' ? (
        <Timeline />
      ) : view === 'insights' ? (
        <Insights />
      ) : workspace.incidents.length === 0 ? (
        <Empty title="No incidents yet">
          Three failed checks in a row open one. Nobody has to create it, and Nodewatch gives it to
          the owner of the asset.
        </Empty>
      ) : (
        <Split
          label="Incident"
          isOpen={item !== undefined}
          onBack={() => go({ item: undefined })}
          backLabel="Incidents"
          list={
            <>
              {chosen && (
                <div className="flex items-center gap-2 border-b bg-accent px-4 py-2">
                  <span className="type-small flex-1 font-medium tabular-nums">
                    {picked.length} selected
                  </span>
                  <Button
                    size="sm"
                    aria-disabled={picked.length === 0}
                    onClick={() => {
                      if (picked.length === 0) return;
                      change({ type: 'acknowledge', ids: picked }, 'Acknowledged');
                      setChosen(undefined);
                    }}
                  >
                    Acknowledge
                  </Button>
                  <PersonChooser
                    label="Assign to"
                    value={undefined}
                    align="end"
                    onSelect={(to) => {
                      for (const id of picked) change({ type: 'assign-incident', id, to });
                      setChosen(undefined);
                    }}
                  >
                    <Button size="sm" variant="outline" disabled={picked.length === 0}>
                      Assign
                    </Button>
                  </PersonChooser>
                </div>
              )}
              {lines.length === 0 ? (
                <Empty
                  title={hasFilter ? 'Nothing matches' : 'No active incidents'}
                  action={
                    hasFilter ? (
                      <Button variant="outline" size="sm" onClick={reset}>
                        Clear the filters
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => setShown('resolved')}>
                        Show resolved incidents
                      </Button>
                    )
                  }
                >
                  {hasFilter
                    ? 'Another filter may hide what you look for.'
                    : 'Everything that is monitored answers.'}
                </Empty>
              ) : (
                <VirtualList
                  label="Incidents"
                  items={lines}
                  keyOf={keyOf}
                  heightOf={heightOf}
                  render={row}
                  activeKey={current?.id}
                  className="pb-4"
                />
              )}
            </>
          }
        >
          {current && lines.length > 0 ? (
            <IncidentRecord incident={current} />
          ) : (
            <Empty title="Nothing is open">Choose an incident from the list.</Empty>
          )}
        </Split>
      )}
    </>
  );
}

const TIMES = [
  { id: '6h', label: '6 h' },
  { id: '24h', label: '24 h' },
  { id: '7d', label: '7 d' },
  { id: '30d', label: '30 d' },
] as const;

/** One row for each asset, on a true scale. Outages that began together stand below each other. */
function Timeline() {
  const { workspace, now, assetOf, go, item, active } = useApp();
  // Many fresh outages would be hairlines on a whole day.
  const fresh = [...active.values()].filter(({ openedAt }) => openedAt > now - 60).length;
  const [range, setRange] = useMemory<(typeof TIMES)[number]['id']>(
    'incidents.range',
    fresh >= 4 ? '6h' : '24h',
  );
  const [isLong, setLong] = useState(false);
  const { minutes, name } = rangeOf(range);
  const from = now - minutes;
  const rows = useMemo(() => {
    const map = new Map<string, Incident[]>();
    for (const incident of workspace.incidents) {
      if ((incident.recoveredAt ?? now) <= from) continue;
      const list = map.get(incident.assetId);
      if (list) list.push(incident);
      else map.set(incident.assetId, [incident]);
    }
    const result: { asset: Asset; incidents: Incident[]; last: number }[] = [];
    for (const [id, incidents] of map) {
      const asset = assetOf(id);
      if (asset) {
        result.push({
          asset,
          incidents,
          last: Math.max(...incidents.map((entry) => entry.openedAt)),
        });
      }
    }
    return result.sort((a, b) => b.last - a.last);
    // `assetOf` follows from the workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, now, from]);
  const shown = isLong ? rows : rows.slice(0, 40);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-8 sm:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Segmented label="Time range" value={range} options={TIMES} onChange={setRange} />
        <p className="type-small text-muted-foreground">
          {plural(rows.length, 'asset')} with outages in the {name}
        </p>
        <ul className="type-caption ml-auto flex gap-4 text-muted-foreground max-sm:ml-0">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="nw-bar-open h-3 w-5 rounded-[2px]" />
            Still down
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="nw-bar-over h-3 w-5 rounded-[2px]" />
            Over
          </li>
        </ul>
      </div>
      {rows.length === 0 ? (
        <Empty title="No outages" className="px-0">
          Nothing was down in the {name}.
        </Empty>
      ) : (
        <div className="relative max-w-[110rem]">
          <div className="nw-gantt-row sticky top-[-1rem] z-10 border-b bg-background py-2">
            <span />
            <Axis from={from} to={now} />
          </div>
          <span aria-hidden="true" className="nw-gantt-row absolute inset-x-0 top-9 bottom-0">
            <span className="relative col-start-2 h-full max-sm:col-start-1">
              {ticksOf(from, now).map(({ at }) => (
                <span
                  key={at}
                  className="absolute inset-y-0 w-px bg-border"
                  style={{ left: `${((at - from) / minutes) * 100}%` }}
                />
              ))}
            </span>
          </span>
          <ul className="relative">
            {shown.map(({ asset, incidents }) => (
              <li key={asset.id} className="nw-gantt-row min-h-10 border-b">
                <span className="type-small truncate max-sm:pt-1.5">{asset.name}</span>
                <span className="relative h-9">
                  {incidents.map((incident) => {
                    const start = Math.max(failedAt(incident), from);
                    const end = answeredAt(incident) ?? now;
                    const stage = stageOf(incident);
                    const isDown = incident.recoveredAt === undefined;
                    const text = `${incident.problem}, ${stageLabel(stage).toLowerCase()}, ${moment(failedAt(incident))} to ${isDown ? 'now' : clock(end)}, ${duration(outageOf(incident, now))}`;
                    return (
                      <button
                        key={incident.id}
                        type="button"
                        title={text}
                        aria-label={`${asset.name}: ${text}`}
                        aria-current={item === incident.id ? 'true' : undefined}
                        onClick={() => go({ view: undefined, item: incident.id })}
                        className={cn(
                          'nw-bar absolute inset-y-2 rounded-[3px]',
                          isDown ? 'nw-bar-open' : 'nw-bar-over',
                        )}
                        style={{
                          left: `${((start - from) / minutes) * 100}%`,
                          width: `max(4px, ${((end - start) / minutes) * 100}%)`,
                        }}
                      >
                        <span className="type-caption block truncate px-1.5 text-left">
                          {incident.problem}
                        </span>
                      </button>
                    );
                  })}
                </span>
                <Latest incidents={incidents} />
              </li>
            ))}
          </ul>
          <div className="nw-gantt-row relative min-h-14 text-muted-foreground">
            <span className="type-caption">Down at the same time</span>
            <DownCount assets={workspace.assets} now={now} range={range} />
          </div>
          {rows.length > shown.length && (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setLong(true)}>
              Show {rows.length - shown.length} more assets
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** The newest incident of a row in words, because short bars have no room for them. */
function Latest({ incidents }: { incidents: Incident[] }) {
  const { now, responsibleFor } = useApp();
  const last = incidents.reduce((a, b) => (b.openedAt > a.openedAt ? b : a));
  const stage = stageOf(last);
  return (
    <span className="type-caption flex min-w-0 flex-col max-sm:pb-2">
      <span className="truncate">
        {last.problem}, {duration(outageOf(last, now))}
        {incidents.length > 1 && (
          <span className="text-muted-foreground">, {incidents.length} in total</span>
        )}
      </span>
      <span className="truncate text-muted-foreground">
        {stageLabel(stage)}
        {stage !== 'RESOLVED' && `, ${responsibleFor(last)?.name ?? 'nobody'}`}
      </span>
    </span>
  );
}

const middle = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length === 0
    ? undefined
    : sorted.length % 2
      ? sorted[half]
      : (sorted[half - 1]! + sorted[half]!) / 2;
};

/** What the history says about the service and about the team. */
function Insights() {
  const { workspace, now, assetOf, openTarget, go } = useApp();
  const data = useMemo(() => {
    const recent = workspace.incidents.filter(({ openedAt }) => openedAt > now - 30 * DAY);
    const perDay = Array.from({ length: 30 }, () => 0);
    const assets = new Map<string, { count: number; minutes: number }>();
    const problems = new Map<string, number>();
    for (const incident of recent) {
      perDay[29 - Math.floor((now - incident.openedAt) / DAY)]!++;
      const entry = assets.get(incident.assetId) ?? { count: 0, minutes: 0 };
      entry.count++;
      entry.minutes += outageOf(incident, now);
      assets.set(incident.assetId, entry);
      problems.set(incident.problem, (problems.get(incident.problem) ?? 0) + 1);
    }
    return {
      recent,
      perDay,
      assets: [...assets].sort(([, a], [, b]) => b.minutes - a.minutes).slice(0, 8),
      problems: [...problems].sort(([, a], [, b]) => b - a),
      acknowledge: middle(
        recent.flatMap(({ acknowledged, openedAt }) =>
          acknowledged ? [acknowledged.at - openedAt] : [],
        ),
      ),
      recover: middle(
        recent.flatMap((incident) =>
          incident.recoveredAt === undefined ? [] : [outageOf(incident, now)],
        ),
      ),
    };
  }, [workspace.incidents, now]);
  const active = workspace.incidents.filter((incident) => stageOf(incident) !== 'RESOLVED');
  const most = Math.max(...data.perDay, 1);
  const longest = data.assets[0]?.[1].minutes ?? 1;
  const stages = STAGES.slice(0, 3);
  if (workspace.incidents.length === 0) {
    return <Empty title="Nothing to compare yet">Insights appear after the first incident.</Empty>;
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-10 sm:px-6">
      <div className="grid max-w-7xl gap-x-12 gap-y-9 @4xl/page:grid-cols-2">
        <section aria-labelledby="now">
          <SectionTitle className="mb-1">
            <span id="now">Active now</span>
          </SectionTitle>
          <table className="type-small w-full tabular-nums">
            <thead className="type-caption text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 text-left font-normal">Severity</th>
                {stages.map(({ id }) => (
                  <th key={id} className="py-2 pl-2 text-left font-normal">
                    <StageMark stage={id} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {IMPORTANCES.map((level) => (
                <tr key={level} className="border-b last:border-0">
                  <th scope="row" className="py-2 text-left font-normal">
                    <Severity level={level} />
                  </th>
                  {stages.map(({ id }) => {
                    const count = active.filter(
                      (incident) =>
                        stageOf(incident) === id && assetOf(incident.assetId)?.importance === level,
                    ).length;
                    return (
                      <td
                        key={id}
                        className={cn('py-2 pl-2', count ? 'font-medium' : 'text-muted-foreground')}
                      >
                        {count || '–'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section aria-labelledby="days">
          <SectionTitle count={data.recent.length} className="mb-1">
            <span id="days">Opened in 30 days</span>
          </SectionTitle>
          <div className="flex gap-2">
            <span
              aria-hidden="true"
              className="type-caption flex h-24 flex-col justify-between text-muted-foreground tabular-nums"
            >
              <span>{most}</span>
              <span>0</span>
            </span>
            <div className="min-w-0 flex-1">
              <div
                role="img"
                aria-label={`${data.recent.length} incidents in 30 days, at most ${most} on one day`}
                className="flex h-24 items-end gap-[2px] border-b"
              >
                {data.perDay.map((count, index) => (
                  <span
                    key={index}
                    title={`${moment(now - (29 - index) * DAY).split(',')[0]}: ${count}`}
                    className="flex h-full flex-1 items-end"
                  >
                    <span
                      className="block w-full rounded-t-[2px] bg-chart-1"
                      style={{ height: `${(count / most) * 100}%` }}
                    />
                  </span>
                ))}
              </div>
              <Axis from={now - 30 * DAY} to={now} className="mt-1" />
            </div>
          </div>
          <dl className="type-small mt-4 grid grid-cols-2 gap-4">
            <div>
              <dt className="text-muted-foreground">Half were acknowledged within</dt>
              <dd className="font-medium">
                {data.acknowledge === undefined ? 'No data' : duration(data.acknowledge)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Half recovered within</dt>
              <dd className="font-medium">
                {data.recover === undefined ? 'No data' : duration(data.recover)}
              </dd>
            </div>
          </dl>
        </section>
        <section aria-labelledby="assets">
          <SectionTitle className="mb-1">
            <span id="assets">Longest unavailable in 30 days</span>
          </SectionTitle>
          <ul className="-mx-2">
            {data.assets.map(([id, { count, minutes }]) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => openTarget({ screen: 'assets', item: id })}
                  className="type-small block w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent"
                >
                  <span className="flex justify-between gap-3">
                    <span className="truncate">{assetOf(id)?.name ?? 'Removed asset'}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {duration(minutes)} in {plural(count, 'outage')}
                    </span>
                  </span>
                  <span className="mt-1 block h-1 rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-chart-1"
                      style={{ width: `${Math.max((minutes / longest) * 100, 1)}%` }}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="problems">
          <SectionTitle className="mb-1">
            <span id="problems">What went wrong in 30 days</span>
          </SectionTitle>
          <ul>
            {data.problems.map(([problem, count]) => (
              <li
                key={problem}
                className="type-small flex justify-between gap-3 border-b py-2 last:border-0"
              >
                {problem}
                <span className="text-muted-foreground tabular-nums">
                  {count} of {data.recent.length}
                </span>
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 -ml-3"
            onClick={() => go({ view: 'timeline' })}
          >
            See them on the timeline
          </Button>
        </section>
      </div>
    </div>
  );
}
