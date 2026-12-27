import type { Stage } from './scenario';

/**
 * How long the line of the outage travels, and when it arrives. The state machine, the drawing
 * and the texts share these values, so nothing can be said or offered before it can be seen.
 */

/** The curve of everything that travels: `--ease-travel` in `landing.css`. */
const [X1, Y1, X2, Y2] = [0.45, 0.05, 0.35, 1];
export const EASE_TRAVEL = `cubic-bezier(${X1}, ${Y1}, ${X2}, ${Y2})`;

const TRAVEL: Partial<Record<Stage, number>> = {
  acknowledged: 700,
  working: 1300,
  resolved: 1100,
};
/** Milliseconds that the line needs to the minute of a stage. */
export const travelTo = (stage: Stage) => TRAVEL[stage] ?? 640;

const bezier = (t: number, a: number, b: number) =>
  3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;

/** The share of the time after which the line has covered a share of its way. */
export function timeOf(way: number): number {
  let [low, high] = [0, 1];
  for (let step = 0; step < 20; step += 1) {
    const middle = (low + high) / 2;
    if (bezier(middle, Y1, Y2) < way) low = middle;
    else high = middle;
  }
  return bezier(low, X1, X2);
}

/** The curve ends so softly that nobody sees the rest of the way. */
const ARRIVED = 0.97;
/** Milliseconds until the line passes a place, given as a share of its way. */
export const passesAt = (stage: Stage, way: number) =>
  Math.round(travelTo(stage) * timeOf(Math.min(way, ARRIVED)));
/** Milliseconds until the line has visibly reached the minute of a stage. */
export const arrivalOf = (stage: Stage) => passesAt(stage, 1);
