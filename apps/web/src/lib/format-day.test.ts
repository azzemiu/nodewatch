import { expect, test } from 'vitest';
import { describeTimeLeft } from './format-day';

const NOW = Date.parse('2026-01-01T12:00:00.000Z');

test.each([
  ['2026-01-31T11:59:59.000Z', '29 days left'],
  ['2026-01-31T12:00:00.000Z', '30 days left'],
  ['2026-01-02T12:00:00.000Z', '1 day left'],
  ['2026-01-02T11:59:59.000Z', 'less than a day left'],
  ['2025-12-31T12:00:00.000Z', 'less than a day left'],
])('until %s', (until, text) => {
  expect(describeTimeLeft(until, NOW)).toBe(text);
});
