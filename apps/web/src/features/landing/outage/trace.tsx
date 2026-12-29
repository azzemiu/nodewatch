import { CircleAlert, X } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { cn } from '@/lib/utils';
import { Swap } from '../demo/swap';
import { IncidentBadge } from '../demo/parts';
import { arrivalOf, passesAt, travelTo } from '../demo/pace';
import { clockAt, minuteOf, progressOf, scenarioAt, type Stage } from '../demo/scenario';
import { HealthBadge } from '../demo/service-status';
import {
  branchPath,
  endOf,
  type Frame,
  frameFor,
  headOf,
  OUTAGE_ENDS,
  OUTAGE_STARTS,
  servicePath,
  shareOf,
  WORK_STARTS,
} from './geometry';

/** From this width on, the drawing is horizontal. The same as in landing.css. */
const WIDE = 1024;
/** What the texts beside a vertical drawing need. The smallest phones have just enough. */
const LABEL_REMS = 9;
/** With larger text than this, a text does not end before the next one begins. */
const MAX_REM = 20;
const readRem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/** All checks of the story. The scenario knows them once it has ended. */
const CHECKS = scenarioAt('resolved').portal.checks.map(({ id, durationMs }) => ({
  id,
  durationMs,
  minute: Number(id.slice(3)),
}));

/** Response times become the length of a mark. */
const lengthOf = (durationMs: number, isVertical: boolean) =>
  ((durationMs - 122) * 1.75 + 14) * (isVertical ? 0.62 : 1);

interface StrokeProps {
  path: string;
  /** How much of it is drawn, from 0 to 1. */
  share: number;
  className: string;
}

function Stroke({ path, share, className }: StrokeProps) {
  return (
    <path
      d={path}
      pathLength={1}
      className={cn('landing-stroke', className)}
      style={{ strokeDashoffset: 1 - share }}
    />
  );
}

/** Places something at a point of the drawing. */
function At({
  frame,
  along,
  across,
  className,
  ref,
  children,
}: {
  frame: Frame;
  along: number;
  across: number;
  className?: string;
  ref?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const [x, y] = frame.isVertical ? [across, along] : [along, across];
  return (
    <div
      ref={ref}
      className={cn('absolute top-0 left-0', className)}
      style={{ translate: `${x}px ${y}px` }}
    >
      {children}
    </div>
  );
}

/**
 * What a line means, beside it. Large text has no room there on a phone, so it is below the
 * drawing then, at a height that later steps do not change.
 */
function Label({
  frame,
  at: [along, across],
  isBelow,
  className,
  children,
}: {
  frame: Frame;
  at: [number, number];
  isBelow: boolean;
  /** The reserved height below the drawing. */
  className: string;
  children: ReactNode;
}) {
  if (isBelow) return <div className={cn('mt-4 px-4', className)}>{children}</div>;
  return (
    <At frame={frame} along={along} across={across}>
      {children}
    </At>
  );
}

interface ChecksProps {
  frame: Frame;
  minute: number;
  stage: Stage;
  isLarge: boolean;
}

function Checks({ frame, minute, stage, isLarge }: ChecksProps) {
  const { isVertical, lanes, along, firstMinute } = frame;
  const previous = useRef(firstMinute);
  const [from, setFrom] = useState(firstMinute);
  useLayoutEffect(() => {
    setFrom(Math.min(previous.current, minute));
    previous.current = minute;
  }, [minute]);
  return CHECKS.filter((check) => check.minute >= firstMinute).map((check) => {
    const isOn = check.minute <= minute;
    // Each check answers when the line passes it.
    const delay = isOn ? passesAt(stage, (check.minute - from) / Math.max(minute - from, 1)) : 0;
    const hasFailed = check.durationMs === undefined;
    const length = hasFailed ? 0 : lengthOf(check.durationMs ?? 0, isVertical);
    return (
      <At key={check.id} frame={frame} along={along(check.minute)} across={lanes.service}>
        <span
          data-outcome={hasFailed ? 'failure' : 'success'}
          data-on={isOn}
          className={cn(
            'landing-check absolute',
            hasFailed
              ? 'flex size-3.5 -translate-1/2 items-center justify-center rounded-[4px] bg-white landing-on-white-critical lg:size-6 lg:rounded-md'
              : 'rounded-full bg-current',
            // The minutes of a drawing on a phone keep their distance with large text.
            hasFailed && isLarge && 'size-[14px]',
            !hasFailed &&
              (isVertical
                ? 'left-2.5 h-1 origin-left -translate-y-1/2'
                : 'bottom-3 w-2 origin-bottom -translate-x-1/2'),
          )}
          style={
            {
              '--delay': `${delay}ms`,
              ...(!hasFailed && { [isVertical ? 'width' : 'height']: `${length}px` }),
            } as CSSProperties
          }
        >
          {hasFailed && (
            <X strokeWidth={4} className={isLarge ? 'size-[10px]' : 'size-2.5 lg:size-4'} />
          )}
        </span>
      </At>
    );
  });
}

/**
 * The time of day at the head of the line. It is read from the place of the head, so it passes
 * every minute on the way and stays true when a step is interrupted.
 */
function Clock({ frame, minute }: { frame: Frame; minute: number }) {
  const head = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(minute);
  const { along, step } = frame;
  const target = along(minute);
  useEffect(() => {
    const read = () => {
      const element = head.current;
      if (!element) return;
      const isMoving = (element.getAnimations?.() ?? []).length > 0;
      const place = isMoving ? parseFloat(getComputedStyle(element).translate) : target;
      // A minute begins just before the head reaches its check.
      setShown(Math.floor(minute + (place - target) / step + 0.1));
      if (isMoving) request = requestAnimationFrame(read);
    };
    let request = requestAnimationFrame(read);
    return () => cancelAnimationFrame(request);
  }, [minute, target, step]);
  return (
    <At
      ref={head}
      frame={frame}
      along={target}
      across={30}
      className="landing-glide font-mono text-sm font-medium"
    >
      <span className="block w-16 -translate-x-1/2 text-center">{clockAt(shown)}</span>
    </At>
  );
}

interface TraceProps {
  stage: Stage;
  /** Only the lines, as a picture. */
  isBare?: boolean;
  className?: string;
}

/**
 * The whole outage as one drawing. The service is a line that is hollow while it is down. The
 * incident and its task branch off, are hollow until Sam starts, and return when the incident
 * is resolved. So the recovery and the resolution are two different places.
 */
export function Trace({ stage, isBare = false, className }: TraceProps) {
  const box = useRef<HTMLDivElement>(null);
  // The shape is known before the first measurement. Otherwise the height of the page would change
  // after the router has scrolled to the section that the address names.
  const [{ width, isWide, rem }, setSize] = useState(() => ({
    width: window.innerWidth,
    rem: readRem(),
    isWide: window.innerWidth >= WIDE,
  }));
  // The line is drawn when it appears, and not before its size is known.
  const [isDrawn, setIsDrawn] = useState(false);
  // With another size, everything has another place. It must be there and not travel to it.
  const [isResizing, setIsResizing] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () =>
      setSize({
        width: element.clientWidth || window.innerWidth,
        rem: readRem(),
        // Includes the scrollbar, as the media queries in landing.css do.
        isWide: window.innerWidth >= WIDE,
      });
    measure();
    const frame = requestAnimationFrame(() => setIsDrawn(true));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      measure();
      setIsResizing(true);
      clearTimeout(timer);
      timer = setTimeout(() => setIsResizing(false), 150);
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const frame = frameFor(width, isWide);
  const { lanes, along, isVertical, step } = frame;
  const scenario = scenarioAt(stage);
  const { portal, incidents, tasks } = scenario;
  const progress = progressOf(scenario);
  const incident = incidents[0];
  const task = tasks.find(({ isIncidentTask }) => isIncidentTask);
  const isResolved = incident?.state === 'Resolved';
  const hasStarted = incident !== undefined && incident.state !== 'Open';

  const minute = isDrawn ? minuteOf(stage) : frame.firstMinute - 1;
  // What the line brings waits for it. A reset answers at once.
  const arrival = stage === 'successful-check' ? 0 : arrivalOf(stage);
  const now = isResolved && isDrawn ? endOf(frame) : isDrawn ? along(minute) : 0;
  const outage = Math.min(Math.max(minute - OUTAGE_STARTS, 0), OUTAGE_ENDS - OUTAGE_STARTS);

  const branch = (lane: 'incident' | 'task', exists: boolean) => {
    const head = headOf(frame, minute);
    const share = !exists || !isDrawn ? 0 : isResolved ? 1 : shareOf(frame, lane, head);
    const open = Math.min(share, shareOf(frame, lane, along(WORK_STARTS)));
    return { path: branchPath(frame, lane), head, share, open };
  };
  const branches = [
    { lane: 'task' as const, ...branch('task', task !== undefined) },
    { lane: 'incident' as const, ...branch('incident', incident !== undefined) },
  ];

  // The texts of a vertical drawing are in one column at the right of all lanes.
  const beside = lanes.task + 32;
  const labels: Record<'service' | 'incident' | 'task', [number, number]> = {
    service: isVertical ? [0, beside] : [along(34) - step / 2, 0],
    incident: isVertical
      ? [along(43) - 2, beside]
      : [along(OUTAGE_STARTS) + 34, lanes.incident + 24],
    task: isVertical ? [along(49) - 10, beside] : [along(OUTAGE_STARTS) + 34, lanes.task + 24],
  };
  const labelWidth = isVertical
    ? { width: Math.min(width - beside - 4, 320) }
    : { width: 9 * step };
  const isLarge = !isBare && isVertical && (rem > MAX_REM || width - beside < LABEL_REMS * rem);

  return (
    <div
      ref={box}
      data-trace={stage}
      data-resizing={isResizing}
      className={cn('landing-trace relative overflow-hidden', className)}
      style={
        {
          [isLarge ? 'paddingTop' : 'height']: frame.height,
          '--travel': `${travelTo(stage)}ms`,
        } as CSSProperties
      }
    >
      {width > 0 && (
        <>
          <svg
            aria-hidden="true"
            width={width}
            height={frame.height}
            className="absolute inset-0 fill-none"
          >
            {/* What is still ahead. */}
            <path d={servicePath(frame)} className="landing-ahead" />
            {!isBare &&
              branches.map(({ lane, path }) => (
                <path key={lane} d={path} className="landing-ahead" strokeDasharray="2 7" />
              ))}
            {branches.map(({ lane, path, share }) => (
              <Stroke key={lane} path={path} share={share} className="landing-line" />
            ))}
            {branches.map(({ lane, path, open }) => (
              <Stroke key={lane} path={path} share={open} className="landing-core" />
            ))}
            <Stroke path={servicePath(frame)} share={now / endOf(frame)} className="landing-line" />
            <Stroke
              path={servicePath(frame, along(OUTAGE_STARTS), along(OUTAGE_ENDS))}
              share={outage / (OUTAGE_ENDS - OUTAGE_STARTS)}
              className="landing-core"
            />
          </svg>
          <div aria-hidden="true">
            <Checks frame={frame} minute={minute} stage={stage} isLarge={isLarge} />
          </div>

          {!isBare && (
            <>
              {!isVertical && <Clock frame={frame} minute={minute} />}
              {branches.map(({ lane, head }) => (
                <At
                  key={lane}
                  frame={frame}
                  along={head}
                  across={lanes[lane]}
                  className="landing-glide"
                >
                  <span
                    aria-hidden="true"
                    data-on={lane === 'task' ? task !== undefined : incident !== undefined}
                    className={cn(
                      'landing-station flex size-8 -translate-1/2 items-center justify-center rounded-full bg-white text-xs font-semibold landing-on-white lg:size-10 lg:text-sm',
                      // Not wider than the distance of the lines.
                      isLarge && 'size-[42px]',
                    )}
                  >
                    {lane === 'task' ? (
                      task?.assignee?.initials
                    ) : (
                      <CircleAlert className={isLarge ? 'size-[26px]' : 'size-5'} />
                    )}
                  </span>
                </At>
              ))}

              <Label frame={frame} at={labels.service} isBelow={isLarge} className="min-h-[5.5rem]">
                <div
                  role="group"
                  aria-label="Service"
                  className="flex flex-col items-start gap-1 lg:flex-row lg:items-center lg:gap-3"
                  style={isVertical && !isLarge ? labelWidth : undefined}
                >
                  <span className="text-[0.9375rem] leading-5 font-semibold">{portal.name}</span>
                  <HealthBadge health={portal.health} delay={arrival} />
                  <Swap id={progress ?? 'none'} delay={arrival} from={[0, 4]}>
                    <span className="type-small text-field-muted">{progress}</span>
                  </Swap>
                </div>
              </Label>
              <Label
                frame={frame}
                at={labels.incident}
                isBelow={isLarge}
                className="min-h-[4.5rem]"
              >
                <div role="group" aria-label="Incident" style={isLarge ? undefined : labelWidth}>
                  <Swap id={incident ? 'open' : 'none'} delay={incident ? 320 : 0} from={[0, -6]}>
                    {incident ? (
                      <span className="flex flex-col items-start gap-1 lg:flex-row lg:items-center lg:gap-3">
                        <span className="text-[0.9375rem] leading-5 font-semibold">
                          {incident.title}
                        </span>
                        <IncidentBadge state={incident.state} />
                      </span>
                    ) : (
                      <span className="type-small text-field-muted">No incident</span>
                    )}
                  </Swap>
                </div>
              </Label>
              <Label frame={frame} at={labels.task} isBelow={isLarge} className="min-h-[5rem]">
                <div role="group" aria-label="Task" style={isLarge ? undefined : labelWidth}>
                  <Swap id={task ? 'given' : 'none'} delay={task ? 320 : 0} from={[0, -6]}>
                    {task ? (
                      <span className="flex flex-col items-start gap-x-3 gap-y-0.5 lg:flex-row lg:items-baseline">
                        <span className="text-[0.9375rem] leading-5 font-semibold">
                          {task.title}
                        </span>
                        <Swap id={task.state} delay={hasStarted ? 300 : 0} from={[0, 4]}>
                          <span className="type-small text-field-muted">
                            {`${task.state}, ${task.assignee?.name ?? 'Unassigned'}`}
                          </span>
                        </Swap>
                      </span>
                    ) : (
                      <span className="type-small text-field-muted">No task</span>
                    )}
                  </Swap>
                </div>
              </Label>
            </>
          )}
        </>
      )}
    </div>
  );
}
