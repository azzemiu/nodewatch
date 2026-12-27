import { cn } from '@/lib/utils';
import type { Asset } from './scenario';
import { FAILURES_TO_CONFIRM } from './scenario';
import { useShift } from './use-shift';

/** Range of the vertical axis in milliseconds. */
const MIN = 100;
const MAX = 200;
const GRID = [200, 150, 100];

const toY = (durationMs: number) => 100 - ((durationMs - MIN) / (MAX - MIN)) * 100;

interface Run {
  /** Its first check, so that it stays the same element while it grows. */
  id: string;
  hasFailed: boolean;
  /** Place of the first and after the last check. */
  start: number;
  end: number;
  points: string[];
}

/**
 * Response times as one line. A failed check has no response time, so the line ends and the time
 * without a response is marked instead. Each check has the same share of the width as in
 * `CheckStrip`. New checks push the older ones out on the left.
 */
export function ResponseChart({ service: { checks, earlier } }: { service: Asset }) {
  const layer = useShift(checks, checks.length);

  const runs: Run[] = [];
  [...earlier, ...checks].forEach(({ id, durationMs }, index) => {
    const start = index - earlier.length;
    const hasFailed = durationMs === undefined;
    if (runs.at(-1)?.hasFailed !== hasFailed) {
      runs.push({ id, hasFailed, start, end: start, points: [] });
    }
    const run = runs.at(-1)!;
    run.end = start + 1;
    if (!hasFailed) run.points.push(`${start + 0.5},${toY(durationMs).toFixed(1)}`);
  });
  const percent = (places: number) => `${(places / checks.length) * 100}%`;

  return (
    <div className="relative h-full">
      {GRID.map((value) => (
        <div
          key={value}
          className="absolute inset-x-0 border-t border-dashed"
          style={{ top: `${toY(value)}%` }}
        >
          <span className="type-caption absolute right-full mr-2 -translate-y-1/2 text-muted-foreground tabular-nums">
            {value}
          </span>
        </div>
      ))}
      <div className="absolute inset-0 overflow-x-clip">
        <div ref={layer} className="absolute inset-0">
          {runs.map(({ id, hasFailed, start, end }) =>
            hasFailed ? (
              <div
                key={id}
                className={cn(
                  'absolute inset-y-0 transition-colors duration-scene',
                  // The third failure confirms the outage.
                  end - start < FAILURES_TO_CONFIRM
                    ? 'bg-status-critical/10'
                    : 'bg-status-critical/18',
                )}
                style={{ left: percent(start), width: percent(end - start) }}
              />
            ) : null,
          )}
          <svg
            viewBox={`0 0 ${checks.length} 100`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            {runs.map(({ id, points }) =>
              points.length > 0 ? (
                <polyline
                  key={id}
                  // A single point needs a second one to be drawn, as a dot.
                  points={(points.length === 1 ? [...points, ...points] : points).join(' ')}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeWidth={2}
                  className="fill-none stroke-chart-1"
                />
              ) : null,
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}
