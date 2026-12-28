import { Check, Mail } from 'lucide-react';
import { type ReactNode, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { type AppState, useApp, useMemory } from './app';
import { DownCount, rangeOf, type RangeId, RANGES, Strip, Tracks } from './charts';
import { decisionsOf } from './decisions';
import { useDialog } from './dialogs';
import {
  type Asset,
  can,
  coverageText,
  DAY,
  duration,
  type Health,
  HEALTH,
  HEALTH_ORDER,
  headline,
  type Incident,
  isLate,
  listed,
  moment,
  outageOf,
  percent,
  plural,
  SEVERITY,
  slowness,
  stageOf,
  type Uptime,
  uptimeOf,
} from './model';
import { Face, HealthIcon, LINK, SectionTitle, Segmented, TaskIcon } from './parts';
import { ActivityList } from './records';
import { Offers } from './settings';
import { PageHeader } from './shell';

const FILL: Record<Health, string> = {
  DOWN: 'bg-status-critical',
  DEGRADED: 'bg-status-warning',
  UNKNOWN: 'nw-missing',
  HEALTHY: 'bg-status-operational/70',
  PAUSED: 'bg-input/60',
  NONE: 'nw-none',
};
const SPANS = RANGES.slice(0, 4);
const VIEWS = [
  { id: 'status', label: 'Status' },
  { id: 'insights', label: 'Insights' },
] as const;

export function OverviewPage() {
  const app = useApp();
  const { workspace } = app;
  if (workspace.assets.length === 0) return <Setup />;
  return <Dashboard />;
}

function Dashboard() {
  const { view, go } = useApp();
  const isInsights = view === 'insights';
  return (
    <>
      <PageHeader
        title="Overview"
        views={
          <Segmented
            label="View"
            value={isInsights ? 'insights' : 'status'}
            options={VIEWS}
            onChange={(id) => go({ view: id === 'status' ? undefined : id })}
          />
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">{isInsights ? <Insights /> : <Status />}</div>
    </>
  );
}

/**
 * Four questions in the order in which people ask them: is everything fine, what is wrong and who
 * does something about it, what do I have to do, and how did it come to this.
 */
function Status() {
  const monitored = useMonitored();
  return (
    <div className="nw-overview">
      <Now />
      <Attention />
      <Yours />
      <History monitored={monitored} />
    </div>
  );
}

function useMonitored() {
  const { workspace } = useApp();
  return useMemo(() => workspace.assets.filter(({ monitor }) => monitor), [workspace.assets]);
}

/** The state of everything in one sentence and one bar. */
function Now() {
  const { workspace, counts, go, assetOf } = useApp();
  const [, setHealth] = useMemory('assets.health', 'all');
  const burst = useMemo(() => burstOf(workspace.incidents), [workspace.incidents]);
  const sites = new Map<string, number>();
  for (const { assetId } of burst) {
    const site = assetOf(assetId)?.site;
    if (site) sites.set(site, (sites.get(site) ?? 0) + 1);
  }
  return (
    <section aria-label="Now" className="nw-wide">
      <h2 className="type-h1">{headline(counts)}</h2>
      {burst.length > 0 && (
        <p className="type-body mt-1 max-w-[100ch] text-pretty">
          {burst.length === counts.DOWN ? `All ${burst.length}` : `${burst.length} of them`} failed
          within {duration(burst.at(-1)!.openedAt - burst[0]!.openedAt + 1)}, from{' '}
          {moment(burst[0]!.openedAt)}:{' '}
          {listed(
            [...sites].sort(([, a], [, b]) => b - a).map(([site, count]) => `${count} in ${site}`),
          )}
          .{' '}
          <button
            type="button"
            className={cn(LINK, 'text-brand')}
            onClick={() => go({ screen: 'incidents', view: 'timeline' })}
          >
            Compare them on the timeline
          </button>
        </p>
      )}
      <Conditions
        onOpen={(health) => {
          setHealth(health);
          go({ screen: 'assets' });
        }}
      />
    </section>
  );
}

const LEVEL = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };
const MOST = 6;
const MOST_OTHERS = 3;
/** Every problem once, with the person and the next step. Those without a response come first. */
function Attention() {
  const app = useApp();
  const { workspace, conditionOf, active, assetOf, go, now, responsibleFor, may, change, me } = app;
  const [, setHealth] = useMemory('assets.health', 'all');
  const show = useDialog();
  const incidents = [...active.values()]
    .flatMap((incident) => {
      const asset = assetOf(incident.assetId);
      return asset ? [{ incident, asset, stage: stageOf(incident) }] : [];
    })
    .sort(
      (a, b) =>
        Number(b.stage === 'OPEN') - Number(a.stage === 'OPEN') ||
        LEVEL[a.asset.importance] - LEVEL[b.asset.importance] ||
        a.incident.openedAt - b.incident.openedAt,
    );
  const others = workspace.assets.filter(
    (asset) => ['DEGRADED', 'UNKNOWN'].includes(conditionOf(asset).health) && !active.has(asset.id),
  );
  const open = incidents.filter(({ stage }) => stage === 'OPEN').length;
  const free = incidents.filter(({ incident }) => !responsibleFor(incident)).length;
  const facts = [
    open > 0 && `${open} without a response`,
    free > 0 && `${free} without a responsible person`,
  ].filter((fact) => fact !== false);
  const total = incidents.length + others.length;
  // The number of incidents is also in the navigation, so this explains the difference.
  const parts = [
    incidents.length > 0 && plural(incidents.length, 'incident'),
    others.length > 0 && `${plural(others.length, 'problem')} without an incident`,
  ].filter((part) => part !== false);
  const row =
    'relative flex min-h-(--nw-line) flex-wrap items-center gap-x-3 gap-y-2 border-t px-5 py-(--nw-row) transition-colors hover:bg-accent/50';
  const open_ =
    'min-w-0 flex-1 basis-40 text-left outline-offset-[-2px] after:absolute after:inset-0';
  return (
    <section aria-labelledby="attention" className="nw-box overflow-hidden">
      <div className="px-5 py-3">
        <SectionTitle
          count={total}
          action={
            total > 0 && (
              <Button variant="ghost" size="sm" onClick={() => go({ screen: 'incidents' })}>
                All incidents
              </Button>
            )
          }
        >
          <span id="attention">Needs attention</span>
        </SectionTitle>
        <p className="type-small text-muted-foreground">
          {total === 0
            ? 'Nothing. Every check that ran was successful.'
            : `${listed(parts)}. ${facts.length > 0 ? `${listed(facts)}.` : 'All have a response.'}`}
        </p>
      </div>
      {total > 0 && (
        <ul>
          {incidents.slice(0, MOST).map(({ incident, asset, stage }) => {
            const person = responsibleFor(incident);
            const name = person?.id === me ? 'You' : person?.name;
            return (
              <li key={incident.id} className={row}>
                <HealthIcon health={conditionOf(asset).health} isQuiet={false} />
                <button
                  type="button"
                  className={open_}
                  onClick={() => go({ screen: 'incidents', item: incident.id })}
                >
                  <span className="type-small block truncate font-medium">{asset.name}</span>
                  <span className="type-caption block truncate text-muted-foreground">
                    {stage === 'RECOVERED'
                      ? `Answers again after ${duration(outageOf(incident, now))}`
                      : `${incident.problem} for ${duration(outageOf(incident, now))}`}
                    {asset.importance === 'CRITICAL' && `, ${SEVERITY.CRITICAL.toLowerCase()}`}
                  </span>
                </button>
                <span
                  className={cn(
                    'type-small flex min-w-0 items-center gap-2',
                    !person && 'text-muted-foreground',
                  )}
                >
                  <Face person={person} />
                  <span className="max-w-36 truncate max-sm:sr-only">{name ?? 'Nobody'}</span>
                </span>
                {may('incidents:respond') && (
                  <span
                    className={cn(
                      'flex w-30 justify-end',
                      stage === 'ACKNOWLEDGED'
                        ? 'max-sm:hidden'
                        : 'max-sm:w-full max-sm:justify-start max-sm:pl-7',
                    )}
                  >
                    {stage === 'ACKNOWLEDGED' ? (
                      <span className="type-caption text-muted-foreground">Acknowledged</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="relative z-10"
                        aria-label={`${stage === 'OPEN' ? 'Acknowledge' : 'Resolve'} ${asset.name}`}
                        onClick={() =>
                          stage === 'OPEN'
                            ? change(
                                { type: 'acknowledge', ids: [incident.id] },
                                `${asset.name} acknowledged`,
                              )
                            : show({ type: 'resolve', incident })
                        }
                      >
                        {stage === 'OPEN' ? 'Acknowledge' : 'Resolve'}
                      </Button>
                    )}
                  </span>
                )}
              </li>
            );
          })}
          {incidents.length > MOST && (
            <li className={row}>
              <button
                type="button"
                className={cn(open_, 'type-small text-brand')}
                onClick={() => go({ screen: 'incidents' })}
              >
                {incidents.length - MOST} more active incidents
              </button>
            </li>
          )}
          {others.slice(0, MOST_OTHERS).map((asset) => (
            <li key={asset.id} className={row}>
              <HealthIcon health={conditionOf(asset).health} />
              <button
                type="button"
                className={open_}
                onClick={() => go({ screen: 'assets', item: asset.id })}
              >
                <span className="type-small block truncate font-medium">{asset.name}</span>
                <span className="type-caption block truncate text-muted-foreground">
                  {conditionOf(asset).finding}
                  {conditionOf(asset).since !== undefined &&
                    ` for ${duration(now - conditionOf(asset).since!)}`}
                </span>
              </button>
              <span className="type-caption text-muted-foreground">No incident</span>
            </li>
          ))}
          {others.length > MOST_OTHERS && (
            <li className={row}>
              <button
                type="button"
                className={cn(open_, 'type-small text-brand')}
                onClick={() => {
                  setHealth('trouble');
                  go({ screen: 'assets', view: 'list' });
                }}
              >
                {others.length - MOST_OTHERS} more without an incident
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** Everything that is mine and due, so that each number has its row. */
function Yours() {
  const app = useApp();
  const { go, may, me, responsibleFor, active, assetOf, conditionOf, now } = app;
  const decisions = decisionsOf(app).filter(
    ({ group, incident }) => (group === 'now' || group === 'today') && !incident,
  );
  const line =
    'flex min-h-(--nw-line) w-full items-center gap-3 px-5 py-(--nw-row) text-left outline-offset-[-2px] transition-colors hover:bg-accent/50';
  const more =
    'type-small min-h-10 w-full px-5 text-left text-brand hover:bg-accent/50 pointer-coarse:min-h-11';
  const mine = [...active.values()].filter((incident) => responsibleFor(incident)?.id === me);
  return (
    <section aria-labelledby="yours" className="nw-box self-start overflow-hidden">
      <div className="px-5 py-3">
        <SectionTitle
          action={
            <Button variant="ghost" size="sm" onClick={() => go({ screen: 'inbox' })}>
              For you
            </Button>
          }
        >
          <span id="yours">Your day</span>
        </SectionTitle>
        <p className="type-small text-pretty text-muted-foreground">
          {!may('incidents:respond')
            ? 'Viewers follow what happens and do not receive work.'
            : decisions.length + mine.length === 0
              ? 'Nothing waits for you today.'
              : listed(
                  [
                    mine.length > 0 && plural(mine.length, 'incident'),
                    decisions.length > 0 && plural(decisions.length, 'task'),
                  ].filter((text) => text !== false),
                )}
        </p>
      </div>
      {mine.length + decisions.length > 0 && (
        <ul>
          {mine.slice(0, 3).map((incident) => {
            const asset = assetOf(incident.assetId);
            return (
              asset && (
                <li key={incident.id} className="border-t">
                  <button
                    type="button"
                    onClick={() => go({ screen: 'incidents', item: incident.id })}
                    className={line}
                  >
                    <HealthIcon health={conditionOf(asset).health} isQuiet={false} />
                    <span className="min-w-0 flex-1">
                      <span className="type-small block truncate font-medium">{asset.name}</span>
                      <span className="type-caption block truncate text-muted-foreground">
                        {stageOf(incident) === 'RECOVERED'
                          ? 'Recovered, needs an outcome'
                          : `Down for ${duration(outageOf(incident, now))}`}
                      </span>
                    </span>
                  </button>
                </li>
              )
            );
          })}
          {mine.length > 3 && (
            <li className="border-t">
              <button type="button" className={more} onClick={() => go({ screen: 'inbox' })}>
                {plural(mine.length - 3, 'more incident')}
              </button>
            </li>
          )}
          {decisions.slice(0, 5).map(({ id, title, hint, task }) => (
            <li key={id} className="border-t">
              <button
                type="button"
                onClick={() => go({ screen: 'inbox', item: id })}
                className={line}
              >
                {task ? (
                  <TaskIcon state={task.state} />
                ) : (
                  <Mail aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="type-small block truncate font-medium">{title}</span>
                  <span
                    className={cn(
                      'type-caption block truncate',
                      task && isLate(task)
                        ? 'text-status-critical-foreground'
                        : 'text-muted-foreground',
                    )}
                  >
                    {hint}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {decisions.length > 5 && (
            <li className="border-t">
              <button type="button" className={more} onClick={() => go({ screen: 'inbox' })}>
                {plural(decisions.length - 5, 'more task')}
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** How it came to this: the same services on one time axis. */
function History({ monitored }: { monitored: Asset[] }) {
  const { counts, now, go, openTarget, conditionOf, active } = useApp();
  const [range, setRange] = useMemory<RangeId>('overview.range', '6h');
  const { minutes, name } = rangeOf(range);
  const [, setHealth] = useMemory('assets.health', 'all');
  /** What is broken now, and then what was broken in this range. */
  const troubled = useMemo(() => {
    const rank: Partial<Record<Health, number>> = { DOWN: 0, DEGRADED: 1, UNKNOWN: 2 };
    return monitored
      .filter(
        (asset) =>
          rank[conditionOf(asset).health] !== undefined ||
          slowness(asset, now) ||
          asset.monitor!.failures.some(({ to }) => (to ?? now) > now - minutes),
      )
      .sort(
        (a, b) =>
          (rank[conditionOf(a).health] ?? 3) - (rank[conditionOf(b).health] ?? 3) ||
          LEVEL[a.importance] - LEVEL[b.importance] ||
          a.name.localeCompare(b.name),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monitored, now, minutes]);
  if (monitored.length === 0) return null;
  // A small team wants to see all of its services, and a large one only what was not normal.
  const isSmall = monitored.length <= 10;
  const shown = isSmall
    ? [...troubled, ...monitored.filter((asset) => !troubled.includes(asset))]
    : troubled.length > 0
      ? troubled.slice(0, 8)
      : monitored.slice(0, 5);
  const calm = monitored.length - troubled.length;
  const isPart = !isSmall && troubled.length > 0;
  return (
    <section aria-labelledby="history" className="nw-wide nw-box px-5 pt-3 pb-4">
      <SectionTitle
        className="flex-wrap"
        action={<Segmented label="Time range" value={range} options={SPANS} onChange={setRange} />}
      >
        <span id="history">{isPart ? 'What was not normal' : 'Services'}</span>
        <span className="type-small ml-2 font-normal text-muted-foreground">in the {name}</span>
      </SectionTitle>
      <div className="mt-2">
        <Tracks
          assets={shown}
          now={now}
          range={range}
          onOpen={(asset) => {
            const incident = active.get(asset.id);
            openTarget(
              incident
                ? { screen: 'incidents', item: incident.id }
                : { screen: 'assets', item: asset.id },
            );
          }}
          detailOf={(asset) => {
            const slow = slowness(asset, now);
            return slow && `${+slow.toFixed(1)} times slower than usual`;
          }}
          footer={
            troubled.length > 3 && (
              <div className="nw-track-row border-t text-muted-foreground">
                <span className="type-caption pl-1">Down at the same time</span>
                <span className="nw-track">
                  <DownCount assets={monitored} now={now} range={range} />
                </span>
                <span className="nw-track-share" />
                <span className="nw-track-value type-small pr-1 text-right tabular-nums">
                  {counts.DOWN} now
                </span>
              </div>
            )
          }
        />
      </div>
      {!isSmall && (
        <p className="type-small mt-3 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
          {isPart && calm > 0 && (
            <span>{plural(calm, 'other service')} answered normally the whole time.</span>
          )}
          <button
            type="button"
            className={cn(LINK, 'text-brand')}
            onClick={() => {
              setHealth(troubled.length > shown.length ? 'trouble' : 'all');
              go({ screen: 'assets', view: 'list' });
            }}
          >
            {troubled.length > shown.length
              ? `${troubled.length - shown.length} more with problems`
              : 'All assets'}
          </button>
        </p>
      )}
    </section>
  );
}

/** Questions for a quiet hour. None of them needs an answer during an outage. */
function Insights() {
  const app = useApp();
  const monitored = useMonitored();
  const { activity } = app.workspace;
  return (
    <div className="nw-insights">
      <div>
        <Availability monitored={monitored} />
        <Ownership app={app} />
      </div>
      <div>
        <Slow monitored={monitored} />
        <Work app={app} />
        <section aria-labelledby="activity" className={BOX}>
          <SectionTitle
            action={
              activity.length > 8 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => app.go({ screen: 'settings', view: 'activity' })}
                >
                  All activity
                </Button>
              )
            }
          >
            <span id="activity">Latest activity</span>
          </SectionTitle>
          {activity.length > 0 ? (
            <ActivityList items={activity.slice(0, 8)} />
          ) : (
            <p className="type-small py-2 text-muted-foreground">Nothing has happened yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
const BOX = 'nw-box px-5 pt-3 pb-4';

/**
 * At least four active outages that began within 15 minutes. They may have one cause, but only
 * the time is known, so nothing more is said.
 */
function burstOf(incidents: Incident[]): Incident[] {
  const active = incidents
    .filter(({ recoveredAt, resolved }) => recoveredAt === undefined && !resolved)
    .sort((a, b) => a.openedAt - b.openedAt);
  let best: Incident[] = [];
  active.forEach((first, index) => {
    const near = active.slice(index).filter(({ openedAt }) => openedAt - first.openedAt <= 15);
    if (near.length > best.length) best = near;
  });
  return best.length >= 4 ? best : [];
}

/** One bar for all assets. Its parts are true to scale, and each one opens its assets. */
function Conditions({ onOpen }: { onOpen: (health: string) => void }) {
  const { counts, workspace } = useApp();
  const parts = HEALTH_ORDER.filter((health) => counts[health] > 0);
  const total = workspace.assets.length;
  // Paused and unmonitored assets are not wrong, but nobody would hear of their outage.
  const covered = total - counts.NONE - counts.PAUSED;
  return (
    <div className="mt-4">
      <div aria-hidden="true" className="flex h-2 gap-[2px] overflow-hidden rounded-full">
        {parts.map((health) => (
          <span
            key={health}
            className={cn('min-w-2', FILL[health])}
            style={{ flexGrow: counts[health], flexBasis: 0 }}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4">
        <ul className="-ml-2 flex flex-wrap gap-x-1">
          {parts.map((health) => (
            <li key={health}>
              <button
                type="button"
                onClick={() => onOpen(health)}
                className="type-small flex h-9 items-center gap-1.5 rounded-md px-2 transition-colors hover:bg-accent pointer-coarse:h-11"
              >
                <HealthIcon health={health} isQuiet={false} />
                <span className="font-semibold tabular-nums">
                  {counts[health].toLocaleString('en-GB')}
                </span>
                <span className="text-muted-foreground">{HEALTH[health].toLowerCase()}</span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => onOpen('all')}
          className="type-small -ml-2 h-9 rounded-md px-2 text-muted-foreground tabular-nums transition-colors hover:bg-accent lg:-mr-2 lg:ml-auto pointer-coarse:h-11"
        >
          {covered === total
            ? `All ${plural(total, 'asset')} monitored`
            : `${covered.toLocaleString('en-GB')} of ${plural(total, 'asset')} monitored`}
        </button>
      </div>
    </div>
  );
}

function Row({
  onOpen,
  title,
  children,
}: {
  onOpen: () => void;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="type-small -mx-2 flex min-h-9 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 text-left transition-colors hover:bg-accent pointer-coarse:min-h-11"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{title}</span>
        {children}
      </button>
    </li>
  );
}

function Availability({ monitored }: { monitored: Asset[] }) {
  const { now, openTarget } = useApp();
  const { list, share, short } = useMemo(() => {
    const known = monitored
      .map((asset) => ({ asset, uptime: uptimeOf(asset, now, 30 * DAY) }))
      .filter((entry): entry is { asset: Asset; uptime: Uptime & { share: number } } => {
        return entry.uptime.share !== undefined;
      });
    // By time and not by service, or a new one would count as much as a whole month.
    const measured = known.reduce((sum, { uptime }) => sum + uptime.coverage, 0);
    return {
      list: known
        .filter(({ uptime }) => uptime.share < 1)
        .sort((a, b) => a.uptime.share - b.uptime.share)
        .slice(0, 6),
      share: measured
        ? known.reduce((sum, { uptime }) => sum + uptime.share * uptime.coverage, 0) / measured
        : undefined,
      short: known.filter(({ uptime }) => coverageText(uptime)).length,
    };
  }, [monitored, now]);
  return (
    <section aria-labelledby="availability" className={BOX}>
      <SectionTitle>
        <span id="availability">Availability in 30 days</span>
      </SectionTitle>
      <p className="type-small mb-2 text-pretty text-muted-foreground">
        <span className="font-medium text-foreground tabular-nums">{percent(share)}</span> of the
        measured time. {list.length > 0 ? 'The lowest:' : 'No outages.'}
      </p>
      <ul>
        {list.map(({ asset, uptime }) => (
          <Row
            key={asset.id}
            title={
              <span className="truncate">
                {asset.name}
                {coverageText(uptime) && (
                  <span className="ml-2 text-muted-foreground">
                    {coverageText(uptime)} measured
                  </span>
                )}
              </span>
            }
            onOpen={() => openTarget({ screen: 'assets', item: asset.id })}
          >
            <span className="w-20 shrink-0 max-sm:hidden">
              <Strip asset={asset} now={now} minutes={30 * DAY} />
            </span>
            <span
              className="w-14 text-right font-medium tabular-nums"
              title={`${duration(uptime.down)} down`}
            >
              {percent(uptime.share)}
            </span>
          </Row>
        ))}
      </ul>
      {short > 0 && (
        <p className="type-caption mt-2 text-pretty text-muted-foreground">
          {plural(short, 'service')} had no results for a part of the time. That time counts neither
          as available nor as down.
        </p>
      )}
    </section>
  );
}

function Slow({ monitored }: { monitored: Asset[] }) {
  const { now, openTarget, conditionOf } = useApp();
  const slow = monitored
    .flatMap((asset) => {
      const factor = slowness(asset, now);
      return factor ? [{ asset, factor }] : [];
    })
    .sort((a, b) => b.factor - a.factor);
  const slowest = [...monitored]
    .filter((asset) => conditionOf(asset).ms !== undefined)
    .sort((a, b) => conditionOf(b).ms! - conditionOf(a).ms!)
    .slice(0, 5);
  const isUnusual = slow.length > 0;
  return (
    <section aria-labelledby="slow" className={cn(BOX, '@container')}>
      <SectionTitle>
        <span id="slow">{isUnusual ? 'Slower than usual' : 'Slowest answers'}</span>
      </SectionTitle>
      <p className="type-small mb-1 text-muted-foreground">
        {isUnusual
          ? 'They work, but take longer than they normally do.'
          : 'All services answer about as fast as usual.'}
      </p>
      <ul>
        {(isUnusual ? slow.slice(0, 5).map(({ asset }) => asset) : slowest).map((asset) => (
          <Row
            key={asset.id}
            title={<span className="truncate">{asset.name}</span>}
            onOpen={() => openTarget({ screen: 'assets', item: asset.id })}
          >
            {isUnusual && (
              <span className="hidden text-muted-foreground tabular-nums @[19rem]:inline">
                usually {asset.monitor!.base} ms
              </span>
            )}
            <span className="w-16 text-right font-medium tabular-nums">
              {conditionOf(asset).ms} ms
            </span>
          </Row>
        ))}
      </ul>
    </section>
  );
}

/** What nobody would notice or answer. */
function Ownership({ app }: { app: AppState }) {
  const { workspace, go, now, counts } = app;
  const [, setOwner] = useMemory('assets.owner', 'all');
  const [, setHealth] = useMemory('assets.health', 'all');
  const [, setPerson] = useMemory('incidents.person', 'all');
  const [, setWho] = useMemory('tasks.who', 'all');
  const [, setKind] = useMemory('tasks.kind', 'all');
  const assets = workspace.assets.filter(({ ownerId }) => !ownerId).length;
  const incidents = workspace.incidents.filter(
    (incident) => stageOf(incident) !== 'RESOLVED' && !app.responsibleFor(incident),
  );
  const oldest = Math.max(...incidents.map((incident) => outageOf(incident, now)), 0);
  const tasks = workspace.tasks.filter(({ state, assigneeId }) => state !== 'DONE' && !assigneeId);
  const late = workspace.tasks.filter(isLate).length;
  const rows = [
    {
      count: incidents.length,
      text: incidents.length === 1 ? 'incident has nobody' : 'incidents have nobody',
      more: oldest ? `up to ${duration(oldest)}` : '',
      open: () => {
        setPerson('nobody');
        go({ screen: 'incidents' });
      },
    },
    {
      count: assets,
      text: assets === 1 ? 'asset has no owner' : 'assets have no owner',
      open: () => {
        setOwner('nobody');
        setHealth('all');
        go({ screen: 'assets', view: 'list' });
      },
    },
    {
      count: counts.NONE,
      text: counts.NONE === 1 ? 'asset is not monitored' : 'assets are not monitored',
      open: () => {
        setOwner('all');
        setHealth('NONE');
        go({ screen: 'assets', view: 'list' });
      },
    },
    {
      count: tasks.length,
      text: tasks.length === 1 ? 'task has nobody' : 'tasks have nobody',
      open: () => {
        setWho('nobody');
        setKind('all');
        go({ screen: 'tasks', view: 'list' });
      },
    },
    {
      count: late,
      text: late === 1 ? 'task is late' : 'tasks are late',
      open: () => {
        setWho('all');
        setKind('late');
        go({ screen: 'tasks', view: 'list' });
      },
    },
  ].filter(({ count }) => count > 0);
  return (
    <section aria-labelledby="gaps" className={BOX}>
      <SectionTitle>
        <span id="gaps">Gaps</span>
      </SectionTitle>
      <p className="type-small mb-1 text-muted-foreground">
        {rows.length > 0
          ? 'What nobody would notice or answer.'
          : 'Everything has an owner and is monitored.'}
      </p>
      <ul>
        {rows.map(({ count, text, more, open }) => (
          <Row
            key={text}
            onOpen={open}
            title={
              <span className="truncate">
                <span className="font-medium tabular-nums">{count.toLocaleString('en-GB')}</span>{' '}
                {text}
              </span>
            }
          >
            {more && <span className="text-muted-foreground">{more}</span>}
          </Row>
        ))}
      </ul>
    </section>
  );
}

function Work({ app }: { app: AppState }) {
  const { workspace, load, openTarget } = app;
  const people = workspace.members
    .filter(({ role }) => can(role, 'work:receive'))
    .map((person) => {
      const tasks = load.get(person.id)?.tasks ?? [];
      return { person, count: tasks.length, late: tasks.filter(isLate).length };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const most = Math.max(people[0]?.count ?? 0, 1);
  return (
    <section aria-labelledby="work" className={BOX}>
      <SectionTitle>
        <span id="work">Most open tasks</span>
      </SectionTitle>
      <p className="type-small mb-1 text-muted-foreground">Who may need help.</p>
      <ul>
        {people.map(({ person, count, late }) => (
          <Row
            key={person.id}
            onOpen={() => openTarget({ screen: 'members', item: person.id })}
            title={
              <>
                <Face person={person} />
                <span className="truncate">{person.name}</span>
              </>
            }
          >
            <span aria-hidden="true" className="flex h-1.5 w-20 rounded-full max-sm:w-10 bg-muted">
              <span
                className="rounded-full bg-chart-1"
                style={{ width: `${(count / most) * 100}%` }}
              />
            </span>
            <span className="min-w-20 text-right tabular-nums">
              {count}
              {late > 0 && <span className="text-muted-foreground">, {late} late</span>}
            </span>
          </Row>
        ))}
      </ul>
    </section>
  );
}

/** The first visit. Each step does something real, and the first one shows its result here. */
function Setup() {
  const { workspace, may } = useApp();
  const show = useDialog();
  const others = workspace.members.length > 1 || workspace.invitations.length > 0;
  const steps = [
    {
      title: 'Add the first service',
      text: 'Give it a name and an address. Nodewatch checks it every minute and shows its first result here.',
      isDone: false,
      action: <Button onClick={() => show({ type: 'asset' })}>Add asset</Button>,
    },
    {
      title: 'Invite somebody who can help',
      text: 'An outage reaches the owner of the service. With two people, one of them can sleep.',
      isDone: others,
      action: (
        <Button variant="outline" onClick={() => show({ type: 'invite' })}>
          Invite member
        </Button>
      ),
    },
    {
      title: 'Plan the first task',
      text: 'Backups, updates and certificates are easy to forget. A date brings them back.',
      isDone: workspace.tasks.length > 0,
      action: (
        <Button variant="outline" onClick={() => show({ type: 'task' })}>
          Create task
        </Button>
      ),
    },
  ];
  return (
    <>
      <PageHeader title="Overview" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="nw-setup">
          <div>
            <h2 className="type-h1">{workspace.name} is ready</h2>
            <p className="type-body mt-1 max-w-[52ch] text-pretty text-muted-foreground">
              {may('assets:manage')
                ? 'Add a service, and this page shows whether it works, how fast it answers and who takes care of it.'
                : 'There is nothing to see yet. An admin adds the first service.'}
            </p>
            {may('assets:manage') && (
              <ol className="mt-6 border-t">
                {steps.map(({ title, text, isDone, action }, index) => (
                  <li
                    key={title}
                    className="flex flex-wrap items-start gap-x-4 gap-y-3 border-b py-4"
                  >
                    <span
                      className={cn(
                        'type-small mt-px inline-flex size-6 shrink-0 items-center justify-center rounded-full border font-medium tabular-nums',
                        isDone && 'border-primary bg-primary text-primary-foreground',
                      )}
                    >
                      {isDone ? <Check aria-hidden="true" className="size-3.5" /> : index + 1}
                      {isDone && <span className="sr-only">Done</span>}
                    </span>
                    <span className="min-w-56 flex-1">
                      <span className="type-h4 block">{title}</span>
                      <span className="type-small block max-w-[52ch] text-pretty text-muted-foreground">
                        {text}
                      </span>
                    </span>
                    {action}
                  </li>
                ))}
              </ol>
            )}
          </div>
          <section aria-labelledby="after" className="nw-box p-5">
            <h2 id="after" className="type-h3">
              What happens when a service goes down
            </h2>
            <ol className="nw-thread type-small mt-3">
              {[
                ['Three checks fail in a row', 'One lost packet wakes nobody.'],
                ['An incident opens', 'The owner of the service gets the task to restore it.'],
                ['Somebody acknowledges it', 'The others see that they can continue their work.'],
                ['Two checks succeed', 'The service has recovered. The outcome is written down.'],
              ].map(([title, text]) => (
                <li key={title} className="relative flex gap-3 py-2">
                  <span
                    aria-hidden="true"
                    className="relative flex w-6 shrink-0 justify-center pt-1.5"
                  >
                    <span className="size-2 rounded-full bg-foreground" />
                  </span>
                  <span>
                    <span className="block font-medium">{title}</span>
                    <span className="text-muted-foreground">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}

export function NoWorkspace() {
  const { world } = useApp();
  const show = useDialog();
  const isInvited = world.received.length > 0;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl px-4 pt-[14vh] pb-12 sm:px-6">
        <h1 className="type-h1">
          {isInvited ? 'Your team is waiting for you' : 'You are not in a workspace yet'}
        </h1>
        <p className="type-body mt-1 max-w-[56ch] text-pretty text-muted-foreground">
          A workspace holds the services, people and work of one team.
        </p>
        {isInvited && (
          <section aria-label="Invitations for you" className="mt-6 rounded-lg border px-5 py-4">
            <Offers />
          </section>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            variant={isInvited ? 'outline' : 'default'}
            onClick={() => show({ type: 'create-workspace' })}
          >
            Create workspace
          </Button>
          <p className="type-small text-muted-foreground">
            {isInvited
              ? 'You can also start your own. You will be its owner.'
              : 'You will be its owner. To join your team, ask them for an invitation.'}
          </p>
        </div>
      </div>
    </div>
  );
}
