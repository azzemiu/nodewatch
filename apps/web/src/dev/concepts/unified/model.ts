import type {
  InvitationDelivery,
  InvitationStatus,
  WorkspacePermission,
  WorkspaceRole,
} from '@nodewatch/shared';

/**
 * Types and rules of the fourth concept. All times are minutes from the moment when the
 * prototype starts, so that the past is negative and nothing depends on the real clock.
 */
export type Role = WorkspaceRole;
export type AssetKind = 'SERVICE' | 'SERVER' | 'NETWORK_DEVICE' | 'COMPUTER';
/** `PAUSED` and `NONE` are not in the API yet. They tell why there is no result. */
export type Health = 'DOWN' | 'DEGRADED' | 'UNKNOWN' | 'HEALTHY' | 'PAUSED' | 'NONE';
export type Stage = 'OPEN' | 'ACKNOWLEDGED' | 'RECOVERED' | 'RESOLVED';
export type TaskState = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type TaskKind = 'PLANNED' | 'PRIMARY' | 'FOLLOW_UP';
/** Proposed for assets. The severity of an incident follows from it. */
export type Importance = 'CRITICAL' | 'HIGH' | 'NORMAL';
/** Proposed for tasks. */
export type Priority = 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW';

export interface Person {
  id: string;
  name: string;
  email: string;
}
export interface Member extends Person {
  role: Role;
  joinedAt: number;
}
export interface Span {
  from: number;
  /** Without an end, it still goes on. */
  to?: number | undefined;
}
export interface Failure extends Span {
  problem: string;
}
export interface Monitor {
  url: string;
  interval: number;
  timeout: number;
  expected: number;
  /** Usual response time in milliseconds. */
  base: number;
  since: number;
  pausedAt?: number | undefined;
  failures: Failure[];
  /** The worker returned nothing. This is not a failure of the service. */
  gaps: Span[];
  slow: (Span & { factor: number })[];
}
export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  address: string;
  site: string;
  ownerId?: string | undefined;
  importance: Importance;
  monitor?: Monitor | undefined;
}
export interface Comment {
  id: string;
  by: string;
  at: number;
  text: string;
}
export interface Incident {
  id: string;
  assetId: string;
  problem: string;
  openedAt: number;
  acknowledged?: { at: number; by: string } | undefined;
  recoveredAt?: number | undefined;
  resolved?: { at: number; by: string; outcome: string } | undefined;
  comments: Comment[];
}
export interface Task {
  id: string;
  title: string;
  description?: string | undefined;
  kind: TaskKind;
  state: TaskState;
  priority: Priority;
  assigneeId?: string | undefined;
  completed?: { at: number; by: string } | undefined;
  /** Days from today. */
  dueIn?: number | undefined;
  assetId?: string | undefined;
  incidentId?: string | undefined;
  labels: string[];
  comments: Comment[];
  createdAt: number;
}
export interface Invitation {
  id: string;
  email: string;
  role: Exclude<Role, 'OWNER'>;
  invitedBy: string;
  sentAt: number;
  delivery: InvitationDelivery;
  answer?: 'ACCEPTED' | 'DECLINED' | 'REVOKED' | undefined;
}
export type Target =
  | { screen: 'incidents' | 'assets' | 'tasks' | 'members'; item: string }
  | { screen: 'workspaces'; item?: undefined };
export interface Activity {
  id: string;
  at: number;
  /** Empty for what Nodewatch did itself. */
  by?: string | undefined;
  text: string;
  target?: Target | undefined;
}
export type NoticeType =
  'OUTAGE' | 'RECOVERY' | 'INCIDENT' | 'TASK' | 'MENTION' | 'INVITATION' | 'DEADLINE';
export interface Notice {
  id: string;
  at: number;
  type: NoticeType;
  title: string;
  text: string;
  isRead: boolean;
  target: Target;
}
export interface Workspace {
  id: string;
  name: string;
  createdAt: number;
  members: Member[];
  invitations: Invitation[];
  assets: Asset[];
  incidents: Incident[];
  tasks: Task[];
  activity: Activity[];
  notices: Notice[];
  deletedAt?: number | undefined;
}

export const ME = 'mira';
export const DAY = 1440;
export const FAILURES_TO_OPEN = 3;
export const SUCCESSES_TO_RECOVER = 2;

// ---------------------------------------------------------------------------------------------
// Permissions

const VIEWER: WorkspacePermission[] = ['workspace:view'];
const MEMBER: WorkspacePermission[] = [
  ...VIEWER,
  'incidents:respond',
  'tasks:write',
  'comments:write',
  'work:receive',
];
const ADMIN: WorkspacePermission[] = [
  ...MEMBER,
  'workspace:manage',
  'members:view-emails',
  'members:manage',
  'assets:manage',
  'monitors:manage',
  'comments:moderate',
];
const OWNER: WorkspacePermission[] = [
  ...ADMIN,
  'admins:manage',
  'ownership:transfer',
  'workspace:delete',
];
/** A copy of `packages/domain`, which the web application may not import. */
export const PERMISSIONS: Record<Role, WorkspacePermission[]> = { OWNER, ADMIN, MEMBER, VIEWER };
export const can = (role: Role, permission: WorkspacePermission) =>
  PERMISSIONS[role].includes(permission);
export const canManageRole = (actor: Role, role: Role) =>
  role !== 'OWNER' && can(actor, role === 'ADMIN' ? 'admins:manage' : 'members:manage');

export const ROLES: { id: Role; label: string; text: string }[] = [
  { id: 'OWNER', label: 'Owner', text: 'Everything, including admins, transfer and deletion' },
  { id: 'ADMIN', label: 'Admin', text: 'Manages assets, monitoring, members and settings' },
  { id: 'MEMBER', label: 'Member', text: 'Responds to incidents and works on tasks' },
  { id: 'VIEWER', label: 'Viewer', text: 'Sees everything and changes nothing' },
];
export const roleLabel = (role: Role) => ROLES.find(({ id }) => id === role)?.label ?? role;

// ---------------------------------------------------------------------------------------------
// Names

export const KINDS: Record<AssetKind, { one: string; many: string }> = {
  SERVICE: { one: 'Service', many: 'Services' },
  SERVER: { one: 'Server', many: 'Servers' },
  NETWORK_DEVICE: { one: 'Network device', many: 'Network devices' },
  COMPUTER: { one: 'Computer', many: 'Computers' },
};
export const HEALTH: Record<Health, string> = {
  DOWN: 'Down',
  DEGRADED: 'Failing checks',
  UNKNOWN: 'No results',
  HEALTHY: 'Healthy',
  PAUSED: 'Paused',
  NONE: 'Not monitored',
};
export const HEALTH_ORDER: Health[] = ['DOWN', 'DEGRADED', 'UNKNOWN', 'HEALTHY', 'PAUSED', 'NONE'];
export const STAGES: { id: Stage; label: string }[] = [
  { id: 'OPEN', label: 'Open' },
  { id: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { id: 'RECOVERED', label: 'Recovered' },
  { id: 'RESOLVED', label: 'Resolved' },
];
export const stageLabel = (stage: Stage) => STAGES.find(({ id }) => id === stage)!.label;
export const SEVERITY: Record<Importance, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  NORMAL: 'Normal',
};
export const IMPORTANCES: Importance[] = ['CRITICAL', 'HIGH', 'NORMAL'];
export const PRIORITY: Record<Priority, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  NORMAL: 'Normal',
  LOW: 'Low',
};
export const PRIORITIES: Priority[] = ['URGENT', 'HIGH', 'NORMAL', 'LOW'];
export const TASK_STATES: { id: TaskState; label: string }[] = [
  { id: 'TODO', label: 'To do' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'DONE', label: 'Done' },
];
export const TASK_KIND: Record<TaskKind, string> = {
  PLANNED: 'Planned',
  PRIMARY: 'Incident',
  FOLLOW_UP: 'Follow-up',
};
export const DELIVERY: Record<InvitationDelivery, { label: string; text: string }> = {
  PENDING: { label: 'Waiting to send', text: 'Nodewatch tries for up to an hour.' },
  SENDING: { label: 'Sending', text: 'The mail server is being contacted.' },
  SENT: { label: 'Sent', text: 'The mail server took it. That does not prove that it arrived.' },
  FAILED: { label: 'Not sent', text: 'Nodewatch does not try again. Send it again yourself.' },
  UNKNOWN: { label: 'Unknown', text: 'Sending was interrupted. It may have arrived.' },
};
export const INVITATION_STATUS: Record<InvitationStatus, string> = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
};
export const INVITATION_DAYS = 7;
export const invitationStatus = ({ answer, sentAt }: Invitation, now: number): InvitationStatus =>
  answer ?? (sentAt + INVITATION_DAYS * DAY <= now ? 'EXPIRED' : 'PENDING');

// ---------------------------------------------------------------------------------------------
// Checks

/** Always the same number from 0 to 1 for the same text, without a stored state. */
export function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  }
  value = Math.imul(value ^ (value >>> 15), 2246822507);
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296;
}

const at = <S extends Span>(spans: S[], minute: number) =>
  spans.find(({ from, to }) => from <= minute && (to === undefined || minute < to));

export interface Condition {
  health: Health;
  /** The technical finding in a few words, such as "HTTP 503". */
  finding: string;
  /** Since when it is like this, if that is known. */
  since?: number;
  /** Milliseconds of the last successful check. */
  ms?: number;
}

export function msAt(asset: Asset, minute: number): number {
  const { base, slow } = asset.monitor!;
  const noise = (hash(`${asset.id}:${minute}`) - 0.5) * 0.24;
  const wave = Math.sin(minute / 173 + base) * 0.06;
  return Math.max(3, Math.round(base * (1 + noise + wave) * (at(slow, minute)?.factor ?? 1)));
}

export function conditionAt(asset: Asset, minute: number): Condition {
  const { monitor } = asset;
  if (!monitor) return { health: 'NONE', finding: 'Not monitored' };
  if (monitor.pausedAt !== undefined && monitor.pausedAt <= minute) {
    return { health: 'PAUSED', finding: 'Checks paused', since: monitor.pausedAt };
  }
  if (minute < monitor.since) return { health: 'UNKNOWN', finding: 'Waiting for the first result' };
  const gap = at(monitor.gaps, minute);
  if (gap) return { health: 'UNKNOWN', finding: 'No results', since: gap.from };
  const failure = at(monitor.failures, minute);
  if (failure) {
    const failed = Math.floor((minute - failure.from) / monitor.interval) + 1;
    return failed >= FAILURES_TO_OPEN
      ? { health: 'DOWN', finding: failure.problem, since: failure.from }
      : {
          health: 'DEGRADED',
          finding: `${failure.problem}, ${failed} of ${FAILURES_TO_OPEN} checks`,
          since: failure.from,
        };
  }
  const ended = monitor.failures.find(
    ({ to }) =>
      to !== undefined &&
      to <= minute &&
      minute < to + (SUCCESSES_TO_RECOVER - 1) * monitor.interval,
  );
  const ms = msAt(asset, minute);
  if (ended) {
    return { health: 'DEGRADED', finding: 'Answers again, 1 of 2 checks', since: ended.to!, ms };
  }
  return { health: 'HEALTHY', finding: `${ms} ms`, ms };
}

/** How many times slower than usual, from one and a half times on. */
export function slowness(asset: Asset, minute: number): number | undefined {
  const { monitor } = asset;
  if (!monitor || conditionAt(asset, minute).health !== 'HEALTHY') return undefined;
  const factor = at(monitor.slow, minute)?.factor ?? 1;
  return factor >= 1.5 ? factor : undefined;
}

export type Result = 'ok' | 'failed' | 'missing' | 'paused' | 'none';
export interface Bucket {
  from: number;
  to: number;
  /** The worst that happened, because a short failure must not disappear in a long range. */
  result: Result;
  ms?: number;
}

const overlaps = ({ from, to }: Span, start: number, end: number) =>
  from < end && (to === undefined || to > start);

export function bucketsOf(asset: Asset, from: number, to: number, count: number): Bucket[] {
  const { monitor } = asset;
  const size = (to - from) / count;
  const inRange = (spans: Span[]) => spans.filter((span) => overlaps(span, from, to));
  const failures = monitor ? inRange(monitor.failures) : [];
  const gaps = monitor ? inRange(monitor.gaps) : [];
  return Array.from({ length: count }, (_, index) => {
    const start = from + index * size;
    const end = start + size;
    const bucket = { from: start, to: end };
    if (!monitor || end <= monitor.since) return { ...bucket, result: 'none' };
    if (failures.some((span) => overlaps(span, start, end))) return { ...bucket, result: 'failed' };
    if (monitor.pausedAt !== undefined && monitor.pausedAt < end) {
      return { ...bucket, result: 'paused' };
    }
    if (gaps.some((span) => overlaps(span, start, end))) return { ...bucket, result: 'missing' };
    return { ...bucket, result: 'ok', ms: msAt(asset, Math.round(end)) };
  });
}

/** Neighbors with the same result, for areas and lines. `end` is exclusive. */
export function runsOf(buckets: Bucket[]): { result: Result; start: number; end: number }[] {
  const runs: { result: Result; start: number; end: number }[] = [];
  buckets.forEach(({ result }, index) => {
    const last = runs.at(-1);
    if (last?.result === result) last.end = index + 1;
    else runs.push({ result, start: index, end: index + 1 });
  });
  return runs;
}

const lengthIn = (spans: Span[], from: number, to: number) =>
  spans.reduce(
    (sum, span) => sum + Math.max(0, Math.min(span.to ?? to, to) - Math.max(span.from, from)),
    0,
  );

export interface Uptime {
  /** The part of the measured time in which the service worked. Empty when nothing was measured. */
  share: number | undefined;
  /** The part of the whole period with a result. A pause or a lost result lowers it. */
  coverage: number;
  /** Minutes with failed checks. */
  down: number;
}
/**
 * Time without results counts neither as working nor as down. That is why every availability
 * needs its coverage next to it: 100% of an hour says little about a month.
 */
export function uptimeOf(asset: Asset, now: number, minutes: number): Uptime {
  const { monitor } = asset;
  if (!monitor) return { share: undefined, coverage: 0, down: 0 };
  const from = Math.max(now - minutes, monitor.since);
  const to = Math.max(from, Math.min(now, monitor.pausedAt ?? now));
  const known = to - from - lengthIn(monitor.gaps, from, to);
  const down = lengthIn(monitor.failures, from, to);
  return {
    share: known > 0 ? 1 - down / known : undefined,
    coverage: Math.max(known, 0) / minutes,
    down,
  };
}
export const availability = (asset: Asset, now: number, days: number) =>
  uptimeOf(asset, now, days * DAY).share;
/** Nothing for complete periods, because then the percentage needs no explanation. */
export const coverageText = ({ share, coverage }: Uptime): string | undefined =>
  share === undefined || coverage > 0.995
    ? undefined
    : `${coverage < 0.01 ? 'under 1' : Math.floor(coverage * 100)}%`;

/** 99.98 %. Never 100 % when something failed. */
export function percent(share: number | undefined): string {
  if (share === undefined) return 'No data';
  if (share === 1) return '100%';
  return `${Math.min(share * 100, 99.99).toFixed(2)}%`;
}

export function lastCheck(asset: Asset, now: number, isSuccess: boolean): number | undefined {
  const { monitor } = asset;
  if (!monitor) return undefined;
  if (!isSuccess) {
    const last = Math.max(
      ...monitor.failures.filter(({ from }) => from <= now).map(({ to }) => (to ?? now + 1) - 1),
    );
    return Number.isFinite(last) ? Math.min(last, now) : undefined;
  }
  let minute = Math.min(now, monitor.pausedAt ?? now);
  for (let turn = 0; turn < 20; turn++) {
    if (minute < monitor.since) return undefined;
    const span = at(monitor.failures, minute) ?? at(monitor.gaps, minute);
    if (!span) return minute;
    minute = span.from - 1;
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Incidents and tasks

export function stageOf({ resolved, recoveredAt, acknowledged }: Incident): Stage {
  if (resolved) return 'RESOLVED';
  if (recoveredAt !== undefined) return 'RECOVERED';
  return acknowledged ? 'ACKNOWLEDGED' : 'OPEN';
}
/** The first failed check, which is two checks before the incident opens. */
export const failedAt = ({ openedAt }: Incident) => openedAt - (FAILURES_TO_OPEN - 1);
/** The first successful check. The second one confirms the recovery. */
export const answeredAt = ({ recoveredAt }: Incident) =>
  recoveredAt === undefined ? undefined : recoveredAt - (SUCCESSES_TO_RECOVER - 1);
/** How long the service was or is unavailable, the same as in its charts and percentages. */
export const outageOf = (incident: Incident, now: number) =>
  (answeredAt(incident) ?? now) - failedAt(incident);

export const isLate = ({ state, dueIn }: Task) =>
  state !== 'DONE' && dueIn !== undefined && dueIn < 0;

// ---------------------------------------------------------------------------------------------
// Texts. The prototype always starts on Monday, 28 December 2026, at 14:32.

const START = Date.UTC(2026, 11, 28, 14, 32);
const dateAt = (minute: number) => new Date(START + minute * 60_000);
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
  return (minute: number) => formatter.format(dateAt(minute));
};
export const clock = format({ hour: '2-digit', minute: '2-digit' });
export const dayText = format({ day: 'numeric', month: 'short' });
export const weekday = format({ weekday: 'short' });
export const longDate = format({ day: 'numeric', month: 'short', year: 'numeric' });
export const MINUTES_TODAY = 14 * 60 + 32;

/** "14:26" today, and "27 Dec, 19:41" before. */
export const moment = (minute: number) =>
  minute >= -MINUTES_TODAY ? clock(minute) : `${dayText(minute)}, ${clock(minute)}`;

export function duration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  if (total < 1) return 'under 1 min';
  if (total < 60) return `${total} min`;
  if (total < DAY)
    return total % 60 ? `${Math.floor(total / 60)} h ${total % 60} min` : `${total / 60} h`;
  // Rounded first, so that 23 hours and 59 minutes do not become 24 hours.
  const all = Math.round(total / 60);
  const days = Math.floor(all / 24);
  const hours = all % 24;
  return hours && days < 7 ? `${days} d ${hours} h` : `${days} d`;
}
export const ago = (minute: number, now: number) =>
  now - minute < 1 ? 'just now' : `${duration(now - minute)} ago`;

export function dueText(dueIn: number | undefined): string {
  if (dueIn === undefined) return 'No date';
  if (dueIn < 0) return `${plural(-dueIn, 'day')} late`;
  if (dueIn === 0) return 'Today';
  if (dueIn === 1) return 'Tomorrow';
  return dueIn < 7 ? weekday(dueIn * DAY) : dayText(dueIn * DAY);
}
/** Inside of a sentence. Names of days and months keep their capital. */
export const dueInText = (dueIn: number | undefined) =>
  dueIn === undefined || dueIn === 0 || dueIn === 1 ? dueText(dueIn).toLowerCase() : dueText(dueIn);
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;
/** "A, B and C" */
export const listed = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const VERB: Partial<Record<Health, [string, string]>> = {
  DOWN: ['is down', 'are down'],
  DEGRADED: ['is failing checks', 'are failing checks'],
  UNKNOWN: ['has no results', 'have no results'],
};
export type Counts = Record<Health, number>;
export function countHealth(conditions: Iterable<Condition>): Counts {
  const counts: Counts = { DOWN: 0, DEGRADED: 0, UNKNOWN: 0, HEALTHY: 0, PAUSED: 0, NONE: 0 };
  for (const { health } of conditions) counts[health]++;
  return counts;
}
/** One sentence about the whole workspace. */
export function headline(counts: Counts): string {
  const parts = (['DOWN', 'DEGRADED', 'UNKNOWN'] as const)
    .filter((health) => counts[health] > 0)
    .map((health, index) => {
      const count = counts[health];
      const verb = VERB[health]![count === 1 ? 0 : 1];
      return index === 0 ? `${plural(count, 'service')} ${verb}` : `${count} ${verb}`;
    });
  if (parts.length > 0) return listed(parts);
  if (counts.HEALTHY === 0) return 'Nothing is monitored yet';
  return counts.HEALTHY === 1
    ? 'The service is healthy'
    : `All ${counts.HEALTHY} services are healthy`;
}
/** Shorter, for the list of workspaces. */
export function healthLine(counts: Counts): string {
  const parts = [
    counts.DOWN && `${counts.DOWN} down`,
    counts.DEGRADED && `${counts.DEGRADED} failing`,
    counts.UNKNOWN && `${counts.UNKNOWN} silent`,
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(' · ');
  if (counts.HEALTHY === 0) return 'Nothing monitored yet';
  return counts.HEALTHY === 1 ? '1 service, healthy' : `All ${counts.HEALTHY} services healthy`;
}
