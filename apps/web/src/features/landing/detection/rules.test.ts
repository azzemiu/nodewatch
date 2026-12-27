import { expect, test } from 'vitest';
import { explain, judge } from './rules';

/** `x` is a failed check and `.` a successful one. */
const read = (checks: string) => [...checks].map((check) => check === 'x');
const health = (checks: string) =>
  judge(read(checks))
    .map(({ isDown }) => (isDown ? 'D' : 'h'))
    .join('');

test('three failures in a row make a service down, and two successes healthy again', () => {
  expect(health('.xx.xx.')).toBe('hhhhhhh');
  expect(health('.xxx...')).toBe('hhhDDhh');
  // One success does not end the outage.
  expect(health('xxx.x.x.')).toBe('hhDDDDDD');
});

test('the incident stays open after the recovery', () => {
  expect(judge(read('.xxx....')).map(({ hasIncident }) => hasIncident)).toEqual([
    ...[false, false, false],
    ...[true, true, true, true, true],
  ]);
  expect(judge(read('x.x.x.x.')).some(({ hasIncident }) => hasIncident)).toBe(false);
});

test('explains the result in words', () => {
  expect(explain(read('.....')).title).toBe('Healthy');
  expect(explain(read('.x...'))).toEqual({
    title: 'Healthy, no incident',
    text: 'One check failed, but never three in a row. No incident is opened.',
  });
  expect(explain(read('.xxx')).title).toBe('Down, incident open');
  expect(explain(read('.xxx')).text).toContain('Check 4');
  expect(explain(read('.xxx..')).title).toBe('Healthy again, incident still open');
});
