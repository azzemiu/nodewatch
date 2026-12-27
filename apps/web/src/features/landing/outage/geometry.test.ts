import { expect, test } from 'vitest';
import { minuteOf, STAGES } from '../demo/scenario';
import { branchPath, endOf, frameFor, headOf, shareOf, WORK_ENDS } from './geometry';

const FRAMES = [
  ...[1024, 1440, 1920, 2560].map((width) => frameFor(width, true)),
  ...[320, 390, 768, 1009].map((width) => frameFor(width, false)),
];

test('every minute and every lane is inside the drawing', () => {
  for (const frame of FRAMES) {
    const across = frame.isVertical ? frame.width : frame.height;
    expect(frame.along(frame.firstMinute)).toBeGreaterThan(0);
    expect(frame.along(WORK_ENDS)).toBeLessThan(endOf(frame));
    expect(frame.lanes.task + frame.radius).toBeLessThan(across);
  }
});

test('a branch grows with each stage and ends where the service is', () => {
  for (const frame of FRAMES) {
    for (const lane of ['incident', 'task'] as const) {
      const shares = STAGES.slice(STAGES.indexOf('task')).map((stage) =>
        shareOf(frame, lane, headOf(frame, minuteOf(stage))),
      );
      expect(shares).toEqual(shares.toSorted((a, b) => a - b));
      expect(shares[0]).toBeGreaterThan(0);
      expect(shares.at(-1)).toBeLessThan(1);
      const { service } = frame.lanes;
      const end = frame.along(WORK_ENDS);
      expect(branchPath(frame, lane)).toMatch(
        new RegExp(`L${frame.isVertical ? `${service} ${end}` : `${end} ${service}`}$`),
      );
    }
  }
});
