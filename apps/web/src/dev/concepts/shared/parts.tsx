import {
  Box,
  Circle,
  CircleCheckBig,
  CircleDot,
  CircleMinus,
  Laptop,
  type LucideIcon,
  Network,
  Server,
  UserRoundX,
} from 'lucide-react';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { type Status, StatusIcon } from '@/components/shared/status';
import { cn } from '@/lib/utils';
import {
  type Asset,
  type AssetKind,
  bucketsOf,
  clock,
  type Health,
  HEALTH_LABEL,
  type Person,
  type Phase,
  PHASE_LABEL,
  runsOf,
  type TaskState,
} from './model';

const STATUS: Record<Exclude<Health, 'NONE'>, Status> = {
  HEALTHY: 'operational',
  DEGRADED: 'warning',
  DOWN: 'critical',
  UNKNOWN: 'unknown',
};
export const KIND_ICON: Record<AssetKind, LucideIcon> = {
  SERVICE: Box,
  SERVER: Server,
  NETWORK_DEVICE: Network,
  COMPUTER: Laptop,
};

/** `isQuiet` leaves healthy services without a color, so that only trouble stands out. */
export function HealthIcon({
  health,
  isQuiet,
  className,
}: {
  health: Health;
  isQuiet?: boolean;
  className?: string;
}) {
  if (health === 'NONE') {
    return (
      <CircleMinus
        aria-hidden="true"
        className={cn('size-4 shrink-0 text-muted-foreground opacity-60', className)}
      />
    );
  }
  return (
    <StatusIcon
      status={STATUS[health]}
      className={cn(isQuiet && health === 'HEALTHY' && 'text-muted-foreground', className)}
    />
  );
}
export function HealthText({
  health,
  children,
  isQuiet,
}: {
  health: Health;
  children?: ReactNode;
  isQuiet?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <HealthIcon health={health} {...(isQuiet && { isQuiet })} />
      {children ?? HEALTH_LABEL[health]}
    </span>
  );
}

const PHASE_STATUS: Record<Phase, Status> = {
  open: 'critical',
  working: 'warning',
  recovered: 'operational',
  resolved: 'offline',
};
export function PhaseText({ phase, className }: { phase: Phase; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      {phase === 'resolved' ? (
        <CircleCheckBig aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      ) : (
        <StatusIcon status={PHASE_STATUS[phase]} />
      )}
      {PHASE_LABEL[phase]}
    </span>
  );
}

const TASK_ICON = { TODO: Circle, IN_PROGRESS: CircleDot, DONE: CircleCheckBig };
export function TaskIcon({ state, className }: { state: TaskState; className?: string }) {
  const Icon = TASK_ICON[state];
  return (
    <Icon
      aria-hidden="true"
      className={cn(
        'size-4 shrink-0',
        state === 'IN_PROGRESS' ? 'text-brand' : 'text-muted-foreground',
        className,
      )}
    />
  );
}

export const initials = (name: string) =>
  name
    .split(' ')
    .map((word) => word[0])
    .join('')
    .slice(0, 2);

/** Hidden from screen readers. Write the name next to it, or in the label around it. */
export function Face({ person, className }: { person: Person | undefined; className?: string }) {
  return (
    <span
      aria-hidden="true"
      title={person?.name ?? 'Unassigned'}
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[0.625rem] leading-none font-semibold select-none',
        person
          ? 'bg-foreground/10 text-foreground'
          : 'border border-dashed border-input text-muted-foreground',
        className,
      )}
    >
      {person ? initials(person.name) : <UserRoundX className="size-1/2" />}
    </span>
  );
}

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm border bg-background px-1 font-sans text-xs text-muted-foreground pointer-coarse:hidden">
      {children}
    </kbd>
  );
}

export function EmptyNote({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start gap-1 py-6', className)}>
      <p className="type-h4">{title}</p>
      {children && (
        <p className="type-small max-w-[52ch] text-pretty text-muted-foreground">{children}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

const HEIGHT = 100;

/**
 * Response times with failed checks as gaps that are marked in the same place. The value under
 * the pointer or the arrow keys is written above the chart, so nothing covers the line.
 */
export function ResponseChart({
  asset,
  minute,
  span = 120,
  className,
}: {
  asset: Asset;
  minute: number;
  /** Minutes. */
  span?: number;
  className?: string;
}) {
  const label = useId();
  const [index, setIndex] = useState<number>();
  const from = minute - span;
  const count = Math.min(span, 90);
  const buckets = useMemo(
    () => bucketsOf(asset, from, minute, count),
    [asset, from, minute, count],
  );
  const runs = useMemo(() => runsOf(asset, from, minute), [asset, from, minute]);
  const top = Math.max(...buckets.map(({ ms }) => ms ?? 0), 100) * 1.15;
  const x = (at: number) => ((at + 0.5) / count) * 100;
  const y = (ms: number) => HEIGHT - (ms / top) * HEIGHT;
  // A gap starts a new line.
  let path = '';
  let isDrawing = false;
  buckets.forEach(({ ms }, at) => {
    if (ms === undefined) {
      isDrawing = false;
      return;
    }
    path += `${isDrawing ? 'L' : 'M'}${x(at).toFixed(2)} ${y(ms).toFixed(2)}`;
    isDrawing = true;
  });
  const shown = buckets[index ?? count - 1];
  const step = (by: number) =>
    setIndex((at) => Math.max(0, Math.min(count - 1, (at ?? count - 1) + by)));
  const value = !shown
    ? ''
    : shown.ms !== undefined
      ? `${shown.ms} ms`
      : shown.failures > 0
        ? 'Failed'
        : 'No result';
  const failed = runs
    .filter(({ outcome }) => outcome === 'failure')
    .reduce((sum, run) => sum + run.to - run.from + 1, 0);

  return (
    <figure className={cn('flex flex-col gap-2', className)}>
      <figcaption className="type-caption flex justify-between gap-3 text-muted-foreground">
        <span id={label}>Response time, last {span / 60} hours</span>
        <span aria-live="polite" className="text-foreground tabular-nums">
          {index === undefined ? 'Now' : clock(shown?.to ?? minute)} · {value}
        </span>
      </figcaption>
      <div
        role="slider"
        tabIndex={0}
        aria-labelledby={label}
        aria-valuemin={0}
        aria-valuemax={count - 1}
        aria-valuenow={index ?? count - 1}
        aria-valuetext={`${clock(shown?.to ?? minute)}, ${value}`}
        aria-description={failed > 0 ? `${failed} failed checks in this period` : undefined}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          event.stopPropagation();
          step(event.key === 'ArrowLeft' ? -1 : 1);
        }}
        onPointerMove={({ clientX, currentTarget }) => {
          const box = currentTarget.getBoundingClientRect();
          const at = Math.floor(((clientX - box.left) / box.width) * count);
          setIndex(Math.max(0, Math.min(count - 1, at)));
        }}
        onPointerLeave={() => setIndex(undefined)}
        onBlur={() => setIndex(undefined)}
        className="relative h-28 touch-pan-y rounded-sm"
      >
        <svg
          viewBox={`0 0 100 ${HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          {[0.25, 0.5, 0.75, 1].map((part) => (
            <line
              key={part}
              x1="0"
              x2="100"
              y1={HEIGHT * part}
              y2={HEIGHT * part}
              className="stroke-border"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {runs
            .filter(({ outcome }) => outcome !== 'success')
            .map((run) => (
              <rect
                key={run.from}
                x={((run.from - from - 1) / span) * 100}
                width={((run.to - run.from + 1) / span) * 100}
                y="0"
                height={HEIGHT}
                className={
                  run.outcome === 'failure'
                    ? 'fill-status-critical-background'
                    : 'fill-muted-foreground/10'
                }
              />
            ))}
          <path
            d={path}
            fill="none"
            strokeWidth="1.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className="stroke-brand"
          />
          {index !== undefined && (
            <line
              x1={x(index)}
              x2={x(index)}
              y1="0"
              y2={HEIGHT}
              className="stroke-foreground"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {runs
          .filter(({ outcome, from: start, to }) => outcome !== 'success' && to - start > span / 12)
          .map((run) => (
            <span
              key={run.from}
              style={{ left: `${((run.from - from - 1) / span) * 100}%` }}
              className={cn(
                'type-caption absolute bottom-1 pl-1.5 font-medium',
                run.outcome === 'failure'
                  ? 'text-status-critical-foreground'
                  : 'text-muted-foreground',
              )}
            >
              {run.outcome === 'failure' ? 'Failed' : 'No results'}
            </span>
          ))}
      </div>
      <div className="type-caption flex justify-between text-muted-foreground tabular-nums">
        <span>{clock(from)}</span>
        <span>0 to {Math.round(top)} ms</span>
        <span>{clock(minute)}</span>
      </div>
    </figure>
  );
}
