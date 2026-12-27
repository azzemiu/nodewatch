import type { CheckOutcome } from '@/components/shared/check-strip';

/**
 * The invented outage that the whole landing page tells. Everything derives from the number of
 * the stage, so that no two parts of a demonstration can disagree. It follows the rules in
 * docs/architecture.md, but it is an illustration. Never use it for the real application.
 */

export interface Person {
  name: string;
  initials: string;
}
export const MIRA: Person = { name: 'Mira Novak', initials: 'MN' };
export const SAM: Person = { name: 'Sam Okafor', initials: 'SO' };
export const LENA: Person = { name: 'Lena Fischer', initials: 'LF' };

export type Health = 'healthy' | 'down' | 'unknown' | 'not-monitored';

export interface Check {
  /** Time of day, which also identifies the check. */
  id: string;
  outcome: CheckOutcome;
  /** Missing for failed checks. */
  durationMs?: number;
}

export interface Asset {
  name: string;
  kind: 'Service' | 'Server' | 'Network device' | 'Computer';
  address: string;
  owner?: Person;
  health: Health;
  /** Empty for assets without a monitor. */
  checks: readonly Check[];
  /** Those just before them, which are still visible while they are pushed out. */
  earlier: readonly Check[];
}

export interface Incident {
  title: string;
  state: 'Open' | 'Acknowledged' | 'Resolved';
  openedAt: string;
  acknowledgedAt?: string;
  /** Confirmed by checks. The incident stays open until somebody resolves it. */
  recoveredAt?: string;
  resolvedAt?: string;
  resolution?: string;
}

export const TASK_STATES = ['To do', 'In progress', 'Done'] as const;
export type TaskState = (typeof TASK_STATES)[number];

export interface Task {
  title: string;
  state: TaskState;
  assignee?: Person;
  isIncidentTask: boolean;
}

export interface Activity {
  id: string;
  time: string;
  text: string;
}

/**
 * The stages with the minute after ten of their latest check. Each demonstration shows a part
 * of them. "down", "incident" and "task" happen at once, and are separate only to be explained.
 */
const TIMELINE = {
  monitoring: 39,
  'successful-check': 40,
  'first-failure': 41,
  'second-failure': 42,
  down: 43,
  incident: 43,
  task: 43,
  acknowledged: 45,
  working: 51,
  'first-success': 52,
  recovered: 53,
  resolved: 56,
};
export type Stage = keyof typeof TIMELINE;
export const STAGES = Object.keys(TIMELINE) as Stage[];
/** The minute after ten. */
export const minuteOf = (stage: Stage) => TIMELINE[stage];

/** Failures in a row that confirm an outage. */
export const FAILURES_TO_CONFIRM = 3;
/** Successes in a row that confirm the recovery. */
export const SUCCESSES_TO_RECOVER = 2;
/** Checks that the charts and strips show. */
export const VISIBLE_CHECKS = 30;
/** The largest number of checks between two stages. */
const MOST_NEW_CHECKS = 8;

const PORTAL = 'Customer portal';
/** The time of day at a minute after ten. */
export const clockAt = (minute: number) => `10:${String(minute).padStart(2, '0')}`;

const FIRST_MINUTE = 10;

// One check per minute from 10:10, with failures from 10:41 to 10:51.
const PORTAL_DURATIONS = [
  138, 141, 136, 144, 149, 143, 139, 137, 142, 151, 158, 149, 143, 140, 138, 145, 141, 136, 139,
  147, 153, 146, 141, 138, 143, 140, 137, 144, 148, 139, 142,
];
const RECOVERED_DURATIONS = [163, 149, 144, 141, 143];
const PORTAL_CHECKS: readonly Check[] = [
  ...PORTAL_DURATIONS,
  ...Array.from({ length: 11 }, () => undefined),
  ...RECOVERED_DURATIONS,
].map((durationMs, index) => ({
  id: clockAt(FIRST_MINUTE + index),
  ...(durationMs === undefined
    ? { outcome: 'failure' as const }
    : { outcome: 'success' as const, durationMs }),
}));

/** The checks that are visible at a minute. */
function visibleChecks(minute: number, checkAt: (minute: number) => Check): readonly Check[] {
  return Array.from({ length: VISIBLE_CHECKS }, (_, index) =>
    checkAt(minute - VISIBLE_CHECKS + 1 + index),
  );
}
const helpDeskCheck = (minute: number): Check => ({
  id: clockAt(minute),
  outcome: 'success',
  durationMs: 88 + ((minute * 5) % 9),
});
const missingCheck = (minute: number): Check => ({ id: clockAt(minute), outcome: 'missing' });

const otherAssets = (minute: number): readonly Asset[] => [
  {
    name: 'Help desk',
    kind: 'Service',
    address: 'help.example.com',
    owner: MIRA,
    health: 'healthy',
    checks: visibleChecks(minute, helpDeskCheck),
    earlier: [],
  },
  {
    name: 'Staff wiki',
    kind: 'Service',
    address: 'wiki.example.com',
    owner: MIRA,
    health: 'unknown',
    checks: visibleChecks(minute, missingCheck),
    earlier: [],
  },
  {
    name: 'File server',
    kind: 'Server',
    address: 'files-01',
    owner: SAM,
    health: 'not-monitored',
    checks: [],
    earlier: [],
  },
  {
    name: 'Office switch',
    kind: 'Network device',
    address: 'switch-01',
    health: 'not-monitored',
    checks: [],
    earlier: [],
  },
  {
    name: 'Reception computer',
    kind: 'Computer',
    address: 'desk-04',
    owner: MIRA,
    health: 'not-monitored',
    checks: [],
    earlier: [],
  },
];

const OTHER_TASKS: readonly Task[] = [
  {
    title: 'Renew help desk certificate',
    state: 'In progress',
    assignee: MIRA,
    isIncidentTask: false,
  },
  { title: 'Replace the office switch', state: 'To do', isIncidentTask: false },
  {
    title: 'Label meeting room equipment',
    state: 'Done',
    assignee: SAM,
    isIncidentTask: false,
  },
];

// From the oldest to the latest, with the stage that adds the entry.
const ACTIVITIES: readonly (Activity & { from: Stage })[] = [
  {
    id: 'label',
    time: '09:52',
    text: 'Sam completed “Label meeting room equipment”',
    from: 'monitoring',
  },
  {
    id: 'switch',
    time: '09:58',
    text: 'Mira created “Replace the office switch”',
    from: 'monitoring',
  },
  {
    id: 'certificate',
    time: '10:12',
    text: 'Mira started “Renew help desk certificate”',
    from: 'monitoring',
  },
  { id: 'wiki', time: '10:27', text: 'Mira registered Staff wiki', from: 'monitoring' },
  { id: 'first', time: '10:41', text: 'Customer portal check failed', from: 'first-failure' },
  { id: 'second', time: '10:42', text: 'Customer portal check failed', from: 'second-failure' },
  { id: 'down', time: '10:43', text: 'Customer portal is down', from: 'down' },
  { id: 'incident', time: '10:43', text: 'Incident opened by Nodewatch', from: 'incident' },
  { id: 'task', time: '10:43', text: 'Task assigned to Sam Okafor', from: 'task' },
  {
    id: 'acknowledged',
    time: '10:45',
    text: 'Sam acknowledged the incident',
    from: 'acknowledged',
  },
  { id: 'recovered', time: '10:53', text: 'Customer portal recovered', from: 'recovered' },
  { id: 'resolved', time: '10:56', text: 'Sam resolved the incident', from: 'resolved' },
];

/** One sentence for each stage, for captions. */
export const NARRATION: Readonly<Record<Stage, string>> = {
  monitoring: 'Nodewatch checks the service every minute.',
  'successful-check': 'Nodewatch checks the service every minute. All is well.',
  'first-failure': 'One check fails. That alone proves nothing.',
  'second-failure': 'Second failure in a row. Still no incident.',
  down: 'Third failure in a row. The service is down.',
  incident: 'Nodewatch opens an incident.',
  task: 'The incident brings a task for Sam, who owns the service.',
  acknowledged: 'Sam acknowledges the incident. Its task is now in progress.',
  working: 'Sam works on it. Checks still fail, but it stays one incident.',
  'first-success': 'A check succeeds again. One more is needed.',
  recovered: 'Two successful checks confirm the recovery. The incident stays open.',
  resolved: 'Sam resolves the incident. Its task is done, too.',
};

export interface Scenario {
  /** Time of the latest check. */
  clock: string;
  portal: Asset;
  failuresInARow: number;
  successesInARow: number;
  /** All assets, the portal first. */
  assets: readonly Asset[];
  /** One at most, because a service has only one unresolved incident. */
  incidents: readonly Incident[];
  /** Also those that are done. */
  tasks: readonly Task[];
  /** From the latest to the oldest. */
  activities: readonly Activity[];
}

/** Applies the rules for an outage and a recovery to all checks until now. */
function isDownAfter(checks: readonly Check[]): boolean {
  let isDown = false;
  let inARow = 0;
  checks.forEach(({ outcome }, index) => {
    inARow = outcome === checks[index - 1]?.outcome ? inARow + 1 : 1;
    if (outcome === 'failure' && inARow >= FAILURES_TO_CONFIRM) isDown = true;
    if (outcome === 'success' && inARow >= SUCCESSES_TO_RECOVER) isDown = false;
  });
  return isDown;
}

export function scenarioAt(stage: Stage): Scenario {
  const reached = (name: Stage) => STAGES.indexOf(stage) >= STAGES.indexOf(name);
  const minute = TIMELINE[stage];

  const known = PORTAL_CHECKS.slice(0, minute - FIRST_MINUTE + 1);
  const checks = known.slice(-VISIBLE_CHECKS);
  const countSince = (other: CheckOutcome) =>
    known.length - 1 - known.findLastIndex(({ outcome }) => outcome === other);

  const portal: Asset = {
    name: PORTAL,
    kind: 'Service',
    address: 'portal.example.com',
    owner: SAM,
    health: isDownAfter(known) ? 'down' : 'healthy',
    checks,
    earlier: known.slice(-VISIBLE_CHECKS - MOST_NEW_CHECKS, -VISIBLE_CHECKS),
  };
  const incident: Incident = {
    title: `${PORTAL} is down`,
    state: reached('resolved') ? 'Resolved' : reached('acknowledged') ? 'Acknowledged' : 'Open',
    openedAt: clockAt(TIMELINE.incident),
    ...(reached('acknowledged') && { acknowledgedAt: clockAt(TIMELINE.acknowledged) }),
    ...(reached('recovered') && { recoveredAt: clockAt(TIMELINE.recovered) }),
    ...(reached('resolved') && {
      resolvedAt: clockAt(TIMELINE.resolved),
      resolution: 'Restarted the web service after a failed update.',
    }),
  };
  const incidentTask: Task = {
    title: `Restore ${PORTAL}`,
    state: reached('resolved') ? 'Done' : reached('acknowledged') ? 'In progress' : 'To do',
    assignee: SAM,
    isIncidentTask: true,
  };

  return {
    clock: clockAt(minute),
    portal,
    failuresInARow: countSince('success'),
    successesInARow: countSince('failure'),
    assets: [portal, ...otherAssets(minute)],
    incidents: reached('incident') ? [incident] : [],
    tasks: reached('task') ? [incidentTask, ...OTHER_TASKS] : OTHER_TASKS,
    activities: ACTIVITIES.filter(({ from }) => reached(from)).toReversed(),
  };
}

/**
 * How far the latest checks are from confirming an outage or a recovery, such as "2 of 3 checks
 * failed". Undefined while nothing is in the balance.
 */
export function progressOf({
  portal,
  failuresInARow,
  successesInARow,
}: Pick<Scenario, 'portal' | 'failuresInARow' | 'successesInARow'>): string | undefined {
  if (failuresInARow > FAILURES_TO_CONFIRM) return `${failuresInARow} failures in a row`;
  if (failuresInARow > 0) return `${failuresInARow} of ${FAILURES_TO_CONFIRM} checks failed`;
  if (portal.health !== 'down') return undefined;
  return `${successesInARow} of ${SUCCESSES_TO_RECOVER} checks passed`;
}
