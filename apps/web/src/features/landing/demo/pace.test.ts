import { expect, test } from 'vitest';
import styles from '../landing.css?raw';
import { arrivalOf, EASE_TRAVEL, passesAt, timeOf, travelTo } from './pace';
import { STAGES } from './scenario';

test('the style sheet has the same curve', () => {
  expect(styles).toContain(`--ease-travel: ${EASE_TRAVEL};`);
});

test('the time of a place follows the curve', () => {
  expect(timeOf(0)).toBeCloseTo(0, 2);
  expect(timeOf(1)).toBeCloseTo(1, 2);
  // Slow at first, so a quarter of the way needs more than a quarter of the time.
  expect(timeOf(0.25)).toBeGreaterThan(0.25);
  expect(timeOf(0.9)).toBeLessThan(0.75);
});

test('the line passes its checks in order and arrives before it stops', () => {
  for (const stage of STAGES) {
    const times = [0.2, 0.4, 0.6, 0.8, 1].map((way) => passesAt(stage, way));
    expect(times).toEqual(times.toSorted((a, b) => a - b));
    expect(times.at(-1)).toBe(arrivalOf(stage));
    expect(arrivalOf(stage)).toBeLessThan(travelTo(stage));
    expect(arrivalOf(stage)).toBeGreaterThan(travelTo(stage) / 2);
  }
});
