/**
 * The drawing of the outage. Time runs along one axis, and three lanes lie across it: the
 * service, its incident, and the task. Large screens read it from left to right, small ones from
 * top to bottom. All values are pixels.
 */
export interface Frame {
  isVertical: boolean;
  width: number;
  height: number;
  /** The first minute with a visible check. */
  firstMinute: number;
  /** Length of one minute. */
  step: number;
  lanes: { service: number; incident: number; task: number };
  along: (minute: number) => number;
  /** Radius of the corners. */
  radius: number;
}

export const OUTAGE_STARTS = 43;
export const OUTAGE_ENDS = 53;
export const WORK_STARTS = 45;
export const WORK_ENDS = 56;

const MAX_CONTENT = 1280;

export function frameFor(width: number, isWide: boolean): Frame {
  if (isWide) {
    const edge = Math.max((width - MAX_CONTENT) / 2, 0) + 32;
    const firstMinute = 34;
    const step = (width - 2 * edge) / 24;
    return {
      isVertical: false,
      width,
      height: 440,
      firstMinute,
      step,
      lanes: { service: 148, incident: 258, task: 356 },
      along: (minute) => edge + (minute - firstMinute + 0.5) * step,
      radius: 26,
    };
  }
  const edge = width >= 640 ? 24 : 16;
  const firstMinute = 38;
  const step = 15;
  return {
    isVertical: true,
    width,
    height: 19 * step + 36,
    firstMinute,
    step,
    lanes: { service: edge + 12, incident: edge + 80, task: edge + 124 },
    along: (minute) => 20 + (minute - firstMinute) * step,
    radius: 14,
  };
}

/** A point of the drawing as `x y`. */
const point = ({ isVertical }: Frame, along: number, across: number) =>
  isVertical ? `${across} ${along}` : `${along} ${across}`;

/** The service from one edge of the drawing to the other, or a part of it. */
export function servicePath(frame: Frame, from = 0, to = endOf(frame)) {
  const { service } = frame.lanes;
  return `M${point(frame, from, service)}L${point(frame, to, service)}`;
}
export const endOf = ({ isVertical, width, height }: Frame) => (isVertical ? height : width);

/** Leaves the service when it goes down, and returns when the incident is resolved. */
export function branchPath(frame: Frame, lane: 'incident' | 'task') {
  const { lanes, radius, along } = frame;
  const start = along(OUTAGE_STARTS);
  const end = along(WORK_ENDS);
  const across = lanes[lane];
  const at = (a: number, b: number) => point(frame, a, b);
  return [
    `M${at(start, lanes.service)}`,
    `L${at(start, across - radius)}`,
    `Q${at(start, across)} ${at(start + radius, across)}`,
    `L${at(end - radius, across)}`,
    `Q${at(end, across)} ${at(end, across - radius)}`,
    `L${at(end, lanes.service)}`,
  ].join('');
}

/** Where the end of a branch is at a minute. It never stops within a corner. */
export function headOf({ along, radius }: Frame, minute: number) {
  const [start, end] = [along(OUTAGE_STARTS) + radius + 6, along(WORK_ENDS) - radius];
  return Math.min(Math.max(along(minute), start), end);
}

/** Length of the quadratic curve in a corner, for a radius of 1. */
const CORNER = 1.6232;

/** The share of a branch that is drawn when its end is at the given place. */
export function shareOf(frame: Frame, lane: 'incident' | 'task', head: number) {
  const { lanes, radius, along } = frame;
  const drop = lanes[lane] - lanes.service - radius + CORNER * radius;
  const start = along(OUTAGE_STARTS) + radius;
  const middle = along(WORK_ENDS) - radius - start;
  return (drop + head - start) / (2 * drop + middle);
}
