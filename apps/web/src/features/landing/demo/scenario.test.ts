import { expect, test } from 'vitest';
import {
  FAILURES_TO_CONFIRM,
  progressOf,
  scenarioAt,
  STAGES,
  SUCCESSES_TO_RECOVER,
  VISIBLE_CHECKS,
} from './scenario';

const ALL = STAGES.map((name) => ({ name, ...scenarioAt(name) }));
const incidentTask = ({ tasks }: (typeof ALL)[number]) => tasks.filter((t) => t.isIncidentTask);

test('three failures in a row confirm the outage, and two successes the recovery', () => {
  expect([FAILURES_TO_CONFIRM, SUCCESSES_TO_RECOVER]).toEqual([3, 2]);
  expect(ALL.map((s) => [s.name, s.failuresInARow, s.portal.health])).toEqual([
    ['monitoring', 0, 'healthy'],
    ['successful-check', 0, 'healthy'],
    ['first-failure', 1, 'healthy'],
    ['second-failure', 2, 'healthy'],
    ['down', 3, 'down'],
    ['incident', 3, 'down'],
    ['task', 3, 'down'],
    ['acknowledged', 5, 'down'],
    ['working', 11, 'down'],
    ['first-success', 0, 'down'],
    ['recovered', 0, 'healthy'],
    ['resolved', 0, 'healthy'],
  ]);
  expect(scenarioAt('first-success').successesInARow).toBe(1);
  expect(scenarioAt('recovered').successesInARow).toBe(2);
});

test('the progress explains every status that does not follow from the last check', () => {
  expect(ALL.map((stage) => [stage.name, progressOf(stage)])).toEqual([
    ['monitoring', undefined],
    ['successful-check', undefined],
    ['first-failure', '1 of 3 checks failed'],
    ['second-failure', '2 of 3 checks failed'],
    ['down', '3 of 3 checks failed'],
    ['incident', '3 of 3 checks failed'],
    ['task', '3 of 3 checks failed'],
    ['acknowledged', '5 failures in a row'],
    ['working', '11 failures in a row'],
    ['first-success', '1 of 2 checks passed'],
    ['recovered', undefined],
    ['resolved', undefined],
  ]);
});

test('one incident follows the outage, and one task the incident', () => {
  const states = ALL.map((s) => [
    ...s.incidents.map(({ state }) => state),
    ...incidentTask(s).map(({ state }) => state),
  ]);
  expect(states).toEqual([
    ...Array.from({ length: 5 }, () => []),
    ['Open'],
    ['Open', 'To do'],
    ...Array.from({ length: 4 }, () => ['Acknowledged', 'In progress']),
    ['Resolved', 'Done'],
  ]);
  const { incidents, tasks, portal, clock } = scenarioAt('task');
  // Nodewatch creates both together with the third failure.
  expect(incidents[0]?.openedAt).toBe(clock);
  expect(tasks[0]?.assignee).toBe(portal.owner);
});

test('the times of the incident are those of the checks and never in the future', () => {
  expect(scenarioAt('resolved').incidents[0]).toMatchObject({
    openedAt: '10:43',
    acknowledgedAt: '10:45',
    recoveredAt: '10:53',
    resolvedAt: '10:56',
  });
  // The recovery alone does not resolve it.
  expect(scenarioAt('recovered').incidents[0]?.resolvedAt).toBeUndefined();
  for (const { clock, activities, incidents } of ALL) {
    const times = activities.map(({ time }) => time);
    expect(times).toEqual(times.toSorted().toReversed());
    const { openedAt = '', acknowledgedAt = '', recoveredAt = '' } = incidents[0] ?? {};
    for (const time of [...times, openedAt, acknowledgedAt, recoveredAt]) {
      expect(time <= clock).toBe(true);
    }
  }
});

test('every stage shows the same number of consecutive checks', () => {
  for (const { portal, clock } of ALL) {
    const minutes = portal.checks.map(({ id }) => Number(id.slice(3)));
    expect(minutes).toHaveLength(VISIBLE_CHECKS);
    expect(minutes).toEqual(minutes.map((_, index) => minutes[0]! + index));
    expect(portal.checks.at(-1)?.id).toBe(clock);
    // A failed check has no response time.
    for (const { outcome, durationMs } of portal.checks) {
      expect(durationMs === undefined).toBe(outcome === 'failure');
    }
  }
});

test('only services have checks, and only a service without results is unknown', () => {
  for (const { kind, checks, health } of scenarioAt('resolved').assets) {
    expect(checks.length > 0).toBe(kind === 'Service');
    expect(health === 'not-monitored').toBe(kind !== 'Service');
    const hasNoResult = checks.length > 0 && checks.every((c) => c.outcome === 'missing');
    expect(health === 'unknown').toBe(hasNoResult);
  }
});
