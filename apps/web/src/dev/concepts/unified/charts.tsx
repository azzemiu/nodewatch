import { memo, type ReactNode, useId, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import {
  type Asset,
  type Bucket,
  bucketsOf,
  clock,
  conditionAt,
  coverageText,
  DAY,
  dayText,
  duration,
  MINUTES_TODAY,
  moment,
  type Result,
  type Uptime,
  percent,
  runsOf,
  uptimeOf,
} from './model';
import { Finding, HealthIcon, Segmented } from './parts';

export const RANGES = [
  { id: '1h', label: '1 h', minutes: 60, name: 'last hour' },
  { id: '6h', label: '6 h', minutes: 360, name: 'last 6 hours' },
  { id: '24h', label: '24 h', minutes: DAY, name: 'last 24 hours' },
  { id: '7d', label: '7 d', minutes: 7 * DAY, name: 'last 7 days' },
  { id: '30d', label: '30 d', minutes: 30 * DAY, name: 'last 30 days' },
] as const;
export type RangeId = (typeof RANGES)[number]['id'];
export const rangeOf = (id: RangeId) => RANGES.find((range) => range.id === id)!;

export function RangePicker({
  value,
  onChange,
}: {
  value: RangeId;
  onChange: (id: RangeId) => void;
}) {
  return <Segmented label="Time range" value={value} options={RANGES} onChange={onChange} />;
}

const STEPS = [10, 15, 30, 60, 120, 240, 360, DAY, 2 * DAY, 5 * DAY, 7 * DAY];
/** Full hours and days, not equal parts of the range. */
export function ticksOf(from: number, to: number, most = 7): { at: number; label: string }[] {
  const step = STEPS.find((entry) => (to - from) / entry <= most) ?? 7 * DAY;
  const ticks = [];
  // Counted from midnight of today.
  let at = Math.ceil((from + MINUTES_TODAY) / step) * step - MINUTES_TODAY;
  for (; at <= to; at += step) {
    ticks.push({ at, label: step >= DAY ? dayText(at) : clock(at) });
  }
  return ticks;
}

/** The hours below or above a chart. `left` and `right` keep labels away from the edges. */
export function Axis({
  from,
  to,
  most,
  className,
}: {
  from: number;
  to: number;
  most?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'nw-label relative h-4 font-normal text-muted-foreground tabular-nums',
        className,
      )}
    >
      {ticksOf(from, to, most)
        .map((tick) => ({ ...tick, part: (tick.at - from) / (to - from) }))
        .filter(({ part }) => part > 0.03 && part < 0.95)
        .map(({ at, label, part }) => (
          <span
            key={at}
            className="absolute -translate-x-1/2 whitespace-nowrap"
            style={{ left: `${part * 100}%` }}
          >
            {label}
          </span>
        ))}
    </div>
  );
}

const RESULT_TEXT: Record<Result, string> = {
  ok: 'Successful',
  failed: 'Failed checks',
  missing: 'No results',
  paused: 'Paused',
  none: 'Not monitored yet',
};
/** The area of everything that is not a successful check. */
const AREA: Record<Exclude<Result, 'ok'>, string> = {
  failed: 'nw-failed',
  missing: 'nw-missing',
  paused: 'nw-paused',
  none: 'nw-none',
};

function Areas({ buckets }: { buckets: Bucket[] }) {
  return runsOf(buckets).map(({ result, start, end }) =>
    result === 'ok' ? null : (
      <span
        key={start}
        className={cn('absolute inset-y-0', AREA[result])}
        style={{
          left: `${(start / buckets.length) * 100}%`,
          width: `${((end - start) / buckets.length) * 100}%`,
        }}
      />
    ),
  );
}
/** Lines between successful checks. They never cross a failure or a gap. */
function linesOf(buckets: Bucket[], y: (ms: number) => number): string {
  return runsOf(buckets)
    .filter(({ result }) => result === 'ok')
    .map(({ start, end }) =>
      buckets
        .slice(start, end)
        .map(({ ms }, index) => `${start + index + 0.5} ${y(ms!).toFixed(1)}`)
        // A single check would be a line without a length.
        .flatMap((point, _, all) => (all.length === 1 ? [point, point] : [point]))
        .join('L'),
    )
    .map((points) => `M${points}`)
    .join('');
}

/** Round numbers for the scale, which always starts at zero. */
function scaleOf(most: number): { top: number; marks: number[] } {
  const rough = most / 3;
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  const step = [1, 2, 2.5, 5, 10].map((part) => part * power).find((entry) => entry >= rough)!;
  const count = Math.ceil(most / step);
  return {
    top: step * count,
    marks: Array.from({ length: count + 1 }, (_, index) => index * step),
  };
}
const msText = (ms: number) =>
  ms >= 1000 ? `${+(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;

/** The response time of one service, with everything that interrupted it in the same place. */
export function ResponseChart({
  asset,
  now,
  range,
  marks = [],
  className,
}: {
  asset: Asset;
  now: number;
  range: RangeId;
  /** Moments of an incident, such as the acknowledgement. */
  marks?: { at: number; label: string }[];
  className?: string;
}) {
  const label = useId();
  const [index, setIndex] = useState<number>();
  const { minutes, name } = rangeOf(range);
  const from = now - minutes;
  const count = Math.min(minutes, 180);
  const buckets = useMemo(() => bucketsOf(asset, from, now, count), [asset, from, now, count]);
  const times = buckets.flatMap(({ ms }) => ms ?? []);
  const { top, marks: levels } = scaleOf(Math.max(...times, 10) * 1.08);
  const kinds = [...new Set(buckets.map(({ result }) => result))].filter((kind) => kind !== 'ok');
  const bucket = index === undefined ? undefined : buckets[index];
  const place = bucket ? ((index! + 0.5) / count) * 100 : 0;
  const average = times.length ? times.reduce((sum, ms) => sum + ms, 0) / times.length : undefined;
  const uptime = useMemo(() => uptimeOf(asset, now, minutes), [asset, now, minutes]);
  const failed = runsOf(buckets).filter(({ result }) => result === 'failed').length;
  const move = (by: number) =>
    setIndex(Math.min(Math.max((index ?? count - 1) + by, 0), count - 1));
  const valueText = (entry: Bucket) =>
    `${moment(entry.to)}, ${entry.ms === undefined ? RESULT_TEXT[entry.result] : msText(entry.ms)}`;

  return (
    <figure className={className} aria-labelledby={label}>
      <figcaption id={label} className="sr-only">
        Response time in the {name}. {average ? `${msText(average)} on average. ` : ''}
        {failed > 0 ? `${failed} periods with failed checks.` : 'No failed checks.'}
      </figcaption>
      <div className="flex">
        <div
          aria-hidden="true"
          className="nw-label relative w-13 shrink-0 font-normal text-muted-foreground tabular-nums"
        >
          {levels.map((level) => (
            <span
              key={level}
              className="absolute right-2.5 translate-y-1/2"
              style={{ bottom: `${(level / top) * 100}%` }}
            >
              {level === 0 ? '0' : msText(level)}
            </span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Time in the chart"
          aria-valuemin={0}
          aria-valuemax={count - 1}
          aria-valuenow={index ?? count - 1}
          aria-valuetext={valueText(bucket ?? buckets.at(-1)!)}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const part = (event.clientX - box.left) / box.width;
            setIndex(Math.min(Math.max(Math.floor(part * count), 0), count - 1));
          }}
          onPointerLeave={() => setIndex(undefined)}
          onBlur={() => setIndex(undefined)}
          onKeyDown={(event) => {
            const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 }[event.key];
            if (!by) return;
            event.preventDefault();
            move(by);
          }}
          className="relative h-(--nw-chart) min-w-0 flex-1 touch-pan-y rounded-sm outline-offset-4"
        >
          {levels.map((level) => (
            <span
              key={level}
              className="absolute inset-x-0 h-px bg-border"
              style={{ bottom: `${(level / top) * 100}%` }}
            />
          ))}
          <Areas buckets={buckets} />
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${count} 100`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            <path
              d={linesOf(buckets, (ms) => 100 - (ms / top) * 100)}
              className="fill-none stroke-chart-1"
              strokeWidth="1.75"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {marks
            .filter(({ at }) => at > from && at <= now)
            .map(({ at, label: text }, line) => {
              const part = ((at - from) / minutes) * 100;
              return (
                <span
                  key={text}
                  className="absolute inset-y-0 border-l border-dashed border-foreground/60"
                  style={{ left: `${part}%` }}
                >
                  <span
                    className={cn(
                      'type-caption absolute rounded-sm bg-background/85 px-1 whitespace-nowrap',
                      part > 75 ? 'right-1' : 'left-1',
                    )}
                    // Below each other, because these moments can be close.
                    style={{ top: `${0.25 + line * 1.25}rem` }}
                  >
                    {text}
                  </span>
                </span>
              );
            })}
          {bucket && (
            <span
              className="pointer-events-none absolute inset-y-0 w-px bg-foreground"
              style={{ left: `${place}%` }}
            >
              {bucket.ms !== undefined && (
                <span
                  className="absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-background bg-chart-1"
                  style={{ bottom: `${(bucket.ms / top) * 100}%` }}
                />
              )}
              <span
                className={cn(
                  'type-caption absolute bottom-2 z-10 rounded-md border bg-popover px-2 py-1 whitespace-nowrap text-popover-foreground shadow-md tabular-nums',
                  place > 50 ? 'right-2' : 'left-2',
                )}
              >
                <span className="block font-medium">
                  {bucket.ms === undefined ? RESULT_TEXT[bucket.result] : msText(bucket.ms)}
                </span>
                <span className="text-muted-foreground">
                  {minutes > 360 && `${moment(bucket.from)} – `}
                  {clock(bucket.to)}
                </span>
              </span>
            </span>
          )}
        </div>
      </div>
      <Axis from={from} to={now} most={6} className="mt-1.5 ml-13" />
      <div className="type-caption mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-muted-foreground">
        {average !== undefined && (
          <span>
            <span className="font-medium text-foreground tabular-nums">{msText(average)}</span> on
            average
          </span>
        )}
        <span>
          <span className="font-medium text-foreground tabular-nums">{percent(uptime.share)}</span>{' '}
          {uptime.share === undefined ? 'for this period' : 'available'}
          {uptime.down > 0 && `, ${duration(uptime.down)} down`}
        </span>
        <Legend kinds={kinds} />
      </div>
      <CoverageNote uptime={uptime} />
    </figure>
  );
}

/**
 * A service without results for half of the time can still have 100%. This says so next to the
 * number, in words, and only when it matters.
 */
export function CoverageNote({ uptime, className }: { uptime: Uptime; className?: string }) {
  if (uptime.share === undefined || uptime.coverage > 0.995) return null;
  return (
    <p className={cn('type-caption mt-1 text-pretty text-muted-foreground', className)}>
      Based on {coverageText(uptime)} of this period. Time without results counts neither as
      available nor as down.
    </p>
  );
}

export function Legend({ kinds, className }: { kinds: Result[]; className?: string }) {
  if (kinds.length === 0) return null;
  return (
    <ul
      className={cn(
        'type-caption flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground',
        className,
      )}
    >
      {kinds.map((kind) => (
        <li key={kind} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn('relative h-3 w-4', kind === 'ok' ? 'nw-ok' : AREA[kind])}
          />
          {RESULT_TEXT[kind]}
        </li>
      ))}
    </ul>
  );
}

/** The last day in a table row. Failures are tall and red, and gaps are empty. */
export const Strip = memo(function Strip({
  asset,
  now,
  minutes = DAY,
  className,
}: {
  asset: Asset;
  now: number;
  minutes?: number;
  className?: string;
}) {
  const buckets = useMemo(() => bucketsOf(asset, now - minutes, now, 48), [asset, now, minutes]);
  const failures = runsOf(buckets).filter(({ result }) => result === 'failed').length;
  if (!asset.monitor) return null;
  return (
    <span
      role="img"
      aria-label={failures > 0 ? `${failures} periods with failed checks` : 'No failed checks'}
      className={cn('relative block h-3.5 w-full', className)}
    >
      {runsOf(buckets).map(({ result, start, end }) => (
        <span
          key={start}
          className={cn('absolute inset-y-0', result === 'ok' ? 'nw-ok' : AREA[result])}
          style={{ left: `${(start / 48) * 100}%`, width: `${((end - start) / 48) * 100}%` }}
        />
      ))}
    </span>
  );
});

const TRACK_POINTS = 160;
const Track = memo(function Track({
  asset,
  now,
  minutes,
}: {
  asset: Asset;
  now: number;
  minutes: number;
}) {
  const buckets = useMemo(
    () => bucketsOf(asset, now - minutes, now, Math.min(minutes, TRACK_POINTS)),
    [asset, now, minutes],
  );
  const base = asset.monitor?.base ?? 1;
  return (
    <span aria-hidden="true" className="relative block h-7">
      <Areas buckets={buckets} />
      <svg
        viewBox={`0 0 ${buckets.length} 28`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full"
      >
        <path
          // The usual time is near the bottom, and a slower service rises above it.
          d={linesOf(buckets, (ms) => Math.max(22 - (ms / base - 1) * 7, 3))}
          className="fill-none stroke-foreground/70"
          strokeWidth="1.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
});

/**
 * Many services on one time axis. The icon and the last column always show the present. Pointing
 * at the tracks looks into the past: one line crosses all services, its time stands above it, and
 * a label says what was true then, so that nobody takes the past for the present.
 */
export function Tracks({
  assets,
  now,
  range,
  onOpen,
  footer,
  detailOf,
}: {
  assets: Asset[];
  now: number;
  range: RangeId;
  onOpen: (asset: Asset) => void;
  /** Below the tracks, on the same axis. */
  footer?: ReactNode;
  detailOf?: (asset: Asset) => ReactNode;
}) {
  const [past, setPast] = useState<{ part: number; id: string | undefined }>();
  const { minutes, label } = rangeOf(range);
  const at = past && Math.round(now - minutes * (1 - past.part));
  return (
    <div
      className="relative"
      onPointerMove={(event) => {
        if (event.pointerType === 'touch') return;
        const axis = event.currentTarget.querySelector('[data-axis]')!.getBoundingClientRect();
        const part = (event.clientX - axis.left) / axis.width;
        const row = (event.target as HTMLElement).closest<HTMLElement>('[data-asset]');
        setPast(part < 0 || part > 1 ? undefined : { part, id: row?.dataset['asset'] });
      }}
      onPointerLeave={() => setPast(undefined)}
    >
      <div className="nw-track-row nw-track-head text-muted-foreground">
        <span className="type-caption max-sm:sr-only">Service</span>
        <span data-axis className="relative block">
          <Axis from={now - minutes} to={now} />
        </span>
        <span className="nw-track-share type-caption text-right">Available, {label}</span>
        <span className="nw-track-value type-caption text-right max-sm:hidden">Now</span>
      </div>
      <ul className="border-t">
        {assets.map((asset) => {
          const condition = conditionAt(asset, now);
          const uptime = uptimeOf(asset, now, minutes);
          const coverage = coverageText(uptime);
          return (
            <li key={asset.id} data-asset={asset.id} className="border-b last:border-0">
              <button
                type="button"
                onClick={() => onOpen(asset)}
                className="nw-track-row w-full text-left transition-colors hover:bg-accent/60"
              >
                <span className="flex min-w-0 items-center gap-2.5 pl-1">
                  <HealthIcon health={condition.health} />
                  <span className="min-w-0">
                    <span className="type-small block truncate font-medium">{asset.name}</span>
                    {detailOf?.(asset) && (
                      <span className="type-caption block truncate text-muted-foreground">
                        {detailOf(asset)}
                      </span>
                    )}
                  </span>
                </span>
                <span className="nw-track relative">
                  <Track asset={asset} now={now} minutes={minutes} />
                  {past?.id === asset.id && at !== undefined && (
                    <span
                      aria-hidden="true"
                      className="type-caption pointer-events-none absolute top-1/2 z-20 flex -translate-y-1/2 items-center gap-2 rounded-md border bg-popover px-2 py-1 whitespace-nowrap text-popover-foreground shadow-md tabular-nums"
                      style={
                        past.part > 0.5
                          ? { right: `calc(${(1 - past.part) * 100}% + 0.5rem)` }
                          : { left: `calc(${past.part * 100}% + 0.5rem)` }
                      }
                    >
                      <span className="text-muted-foreground">At {moment(at)}</span>
                      <Finding condition={conditionAt(asset, at)} />
                    </span>
                  )}
                </span>
                <span className="nw-track-share type-small text-right tabular-nums">
                  {percent(uptime.share)}
                  {coverage && (
                    <span className="type-caption block text-muted-foreground">
                      {coverage} measured
                    </span>
                  )}
                </span>
                <span className="nw-track-value type-small flex justify-end pr-1">
                  <Finding condition={condition} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {footer}
      {past && at !== undefined && (
        <span aria-hidden="true" className="nw-track-row pointer-events-none absolute inset-0">
          <span className="relative col-start-2 h-full">
            <span
              className="absolute top-7 bottom-0 w-px bg-foreground"
              style={{ left: `${past.part * 100}%` }}
            />
            <span
              className="nw-label absolute top-1 -translate-x-1/2 rounded-sm bg-foreground px-1.5 py-0.5 whitespace-nowrap text-background tabular-nums"
              style={{ left: `clamp(2rem, ${past.part * 100}%, calc(100% - 2rem))` }}
            >
              {moment(at)}
            </span>
          </span>
        </span>
      )}
    </div>
  );
}

/** How many services were down at the same time. Every step is one failure or recovery. */
export function DownCount({
  assets,
  now,
  range,
  className,
}: {
  assets: Asset[];
  now: number;
  range: RangeId;
  className?: string;
}) {
  const { minutes, name } = rangeOf(range);
  const count = Math.min(minutes, 120);
  const values = useMemo(() => {
    const size = minutes / count;
    const result = Array.from({ length: count }, () => 0);
    for (const { monitor } of assets) {
      for (const span of monitor?.failures ?? []) {
        const first = Math.max(0, Math.floor((span.from - now + minutes) / size));
        const last = Math.min(
          count - 1,
          Math.floor(((span.to ?? now) - now + minutes - 0.01) / size),
        );
        for (let index = first; index <= last; index++) result[index]!++;
      }
    }
    return result;
  }, [assets, now, minutes, count]);
  const most = Math.max(...values);
  return (
    <span
      role="img"
      aria-label={`At most ${most} services failed at the same time in the ${name}`}
      className={cn('relative flex h-10 items-end', className)}
    >
      {values.map((value, index) => (
        <span
          key={index}
          className="flex-1 bg-status-critical/75"
          style={{ height: most ? `${(value / most) * 100}%` : 0 }}
        />
      ))}
    </span>
  );
}
