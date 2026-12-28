import type { WorkspaceRole } from '@nodewatch/shared';

/**
 * The invented world of the design concepts and the rules that it follows. All times are minutes
 * relative to 14:32 on Monday, 28 December 2026, so the past is negative. Every state is derived
 * for a point in time, which keeps checks, incidents and tasks consistent with each other. The
 * rules are those of docs/architecture.md, but this is an illustration and not the real domain.
 */

export type Role = WorkspaceRole;
export type AssetKind = 'SERVICE' | 'SERVER' | 'NETWORK_DEVICE' | 'COMPUTER';
/** NONE is an asset without a monitor. */
export type Health = 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'UNKNOWN' | 'NONE';
export type IncidentState = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
export type TaskState = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type TaskKind = 'PLANNED' | 'PRIMARY' | 'FOLLOW_UP';

export interface Person {
  id: string;
  name: string;
  email: string;
}
export interface Member extends Person {
  role: Role;
  joinedAt: number;
}
export interface Invitation {
  id: string;
  email: string;
  role: Role;
  invitedBy: string;
  sentAt: number;
  delivery: 'SENT' | 'UNKNOWN';
}
interface Span {
  from: number;
  /** The last minute. Missing while it lasts. */
  to?: number;
}
export interface Monitor {
  url: string;
  /** Usual response time in milliseconds. */
  base: number;
  /** No result exists before this minute. */
  since: number;
  outages?: (Span & { error: string; status?: number })[];
  /** The worker returned no result. */
  gaps?: Span[];
  slow?: (Span & { factor: number })[];
}
export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  address: string;
  ownerId?: string | undefined;
  monitor?: Monitor;
}
export interface Incident {
  id: string;
  assetId: string;
  openedAt: number;
  acknowledged?: { at: number; by: string };
  /** Only for the history. Otherwise it follows from the checks. */
  recoveredAt?: number;
  resolved?: { at: number; by: string; outcome: string };
}
export interface Task {
  id: string;
  title: string;
  kind: TaskKind;
  state: TaskState;
  assigneeId?: string | undefined;
  completedById?: string | undefined;
  /** Days from today. */
  dueIn?: number | undefined;
  assetId?: string | undefined;
  incidentId?: string;
}
export interface WorkspaceEvent {
  id: string;
  at: number;
  by: string;
  text: string;
}
export interface Workspace {
  id: string;
  name: string;
  /** The role of the person who uses the prototype. */
  role: Role;
  members: Member[];
  invitations: Invitation[];
  assets: Asset[];
  incidents: Incident[];
  tasks: Task[];
  events: WorkspaceEvent[];
}

export const FAILURES_TO_CONFIRM = 3;
export const SUCCESSES_TO_RECOVER = 2;

export const KINDS: Record<AssetKind, { one: string; many: string }> = {
  SERVICE: { one: 'Service', many: 'Services' },
  SERVER: { one: 'Server', many: 'Servers' },
  NETWORK_DEVICE: { one: 'Network device', many: 'Network devices' },
  COMPUTER: { one: 'Computer', many: 'Computers' },
};
export const HEALTH_LABEL: Record<Health, string> = {
  DOWN: 'Down',
  DEGRADED: 'Failing checks',
  UNKNOWN: 'Unknown',
  HEALTHY: 'Healthy',
  NONE: 'Not monitored',
};
/** What needs attention first. */
export const HEALTH_ORDER: Health[] = ['DOWN', 'DEGRADED', 'UNKNOWN', 'HEALTHY', 'NONE'];
export const TASK_STATES: { id: TaskState; label: string }[] = [
  { id: 'TODO', label: 'To do' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'DONE', label: 'Done' },
];
export const TASK_KIND_LABEL: Record<TaskKind, string> = {
  PRIMARY: 'Incident',
  FOLLOW_UP: 'Follow-up',
  PLANNED: 'Planned',
};
export const ROLES: { id: Role; label: string; can: string }[] = [
  { id: 'OWNER', label: 'Owner', can: 'Everything, including admins, transfer and deletion' },
  { id: 'ADMIN', label: 'Admin', can: 'Manages assets, monitors, members and settings' },
  { id: 'MEMBER', label: 'Member', can: 'Responds to incidents and works on tasks' },
  { id: 'VIEWER', label: 'Viewer', can: 'Sees everything, changes nothing' },
];
export const roleLabel = (role: Role) => ROLES.find(({ id }) => id === role)?.label ?? role;

// Permissions, as in packages/domain.
export const canWork = (role: Role) => role !== 'VIEWER';
export const canManage = (role: Role) => role === 'OWNER' || role === 'ADMIN';
export const canManageRole = (actor: Role, role: Role) =>
  role !== 'OWNER' && (role === 'ADMIN' ? actor === 'OWNER' : canManage(actor));

const covers = (span: Span, minute: number) => minute >= span.from && minute <= (span.to ?? 1e9);

/** The same number for the same input, from 0 to 1. */
function noise(seed: string, minute: number): number {
  let hash = 2166136261 ^ (minute * 374761393);
  for (let index = 0; index < seed.length; index++) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

export interface Check {
  minute: number;
  outcome: 'success' | 'failure' | 'missing';
  ms?: number;
  /** HTTP status, or why there is none. */
  detail: string;
}

export function checkAt({ id, monitor }: Asset, minute: number): Check {
  if (!monitor || minute < monitor.since || monitor.gaps?.some((gap) => covers(gap, minute))) {
    return { minute, outcome: 'missing', detail: 'No result' };
  }
  const outage = monitor.outages?.find((span) => covers(span, minute));
  if (outage) return { minute, outcome: 'failure', detail: outage.error };
  const slow = monitor.slow?.find((span) => covers(span, minute))?.factor ?? 1;
  const wave = 1 + 0.08 * Math.sin(minute / 37 + monitor.base);
  const ms = Math.round(monitor.base * slow * wave * (0.92 + 0.2 * noise(id, minute)));
  return { minute, outcome: 'success', ms, detail: '200' };
}

/** How many results at the end are the same. */
function streak(asset: Asset, minute: number, outcome: Check['outcome'], limit: number): number {
  let count = 0;
  while (count < limit && checkAt(asset, minute - count).outcome === outcome) count++;
  return count;
}
export const failuresInARow = (asset: Asset, minute: number) =>
  streak(asset, minute, 'failure', FAILURES_TO_CONFIRM);

export function healthAt(asset: Asset, minute: number): Health {
  if (!asset.monitor) return 'NONE';
  if (streak(asset, minute, 'missing', 2) === 2) return 'UNKNOWN';
  const failures = failuresInARow(asset, minute);
  if (failures === FAILURES_TO_CONFIRM) return 'DOWN';
  if (failures > 0) return 'DEGRADED';
  // One success is not a recovery yet.
  if (
    streak(asset, minute, 'success', SUCCESSES_TO_RECOVER) < SUCCESSES_TO_RECOVER &&
    failuresInARow(asset, minute - 1) === FAILURES_TO_CONFIRM
  ) {
    return 'DOWN';
  }
  return 'HEALTHY';
}

/** The minute of the second success after the last failure. */
export function recoveredAt(incident: Incident, asset: Asset, minute: number): number | undefined {
  if (incident.recoveredAt !== undefined) {
    return incident.recoveredAt <= minute ? incident.recoveredAt : undefined;
  }
  let recovered: number | undefined;
  let successes = 0;
  const end = Math.min(minute, incident.resolved?.at ?? minute);
  for (let at = incident.openedAt; at <= end; at++) {
    successes = checkAt(asset, at).outcome === 'success' ? successes + 1 : 0;
    if (successes === 0) recovered = undefined;
    else if (successes === SUCCESSES_TO_RECOVER) recovered = at;
  }
  return recovered;
}

export function incidentStateAt(incident: Incident, minute: number): IncidentState | undefined {
  if (incident.openedAt > minute) return undefined;
  if (incident.resolved && incident.resolved.at <= minute) return 'RESOLVED';
  return incident.acknowledged && incident.acknowledged.at <= minute ? 'ACKNOWLEDGED' : 'OPEN';
}

/** The part of its life that an incident is in, which decides who has to do what. */
export type Phase = 'open' | 'working' | 'recovered' | 'resolved';
export function phaseOf(incident: Incident, asset: Asset, minute: number): Phase {
  const state = incidentStateAt(incident, minute);
  if (state === 'RESOLVED') return 'resolved';
  if (recoveredAt(incident, asset, minute) !== undefined) return 'recovered';
  return state === 'ACKNOWLEDGED' ? 'working' : 'open';
}
export const PHASE_LABEL: Record<Phase, string> = {
  open: 'Open',
  working: 'Acknowledged',
  recovered: 'Recovered, not resolved',
  resolved: 'Resolved',
};

export const activeIncident = (workspace: Workspace, assetId: string, minute: number) =>
  workspace.incidents.find(
    (incident) =>
      incident.assetId === assetId &&
      incident.openedAt <= minute &&
      incidentStateAt(incident, minute) !== 'RESOLVED',
  );

export interface Bucket {
  from: number;
  to: number;
  ms?: number | undefined;
  failures: number;
  missing: number;
}
/** Joins the checks of a period, so that a chart has as many points as it can show. */
export function bucketsOf(asset: Asset, from: number, to: number, count: number): Bucket[] {
  const size = (to - from) / count;
  return Array.from({ length: count }, (_, index) => {
    const start = Math.round(from + index * size) + 1;
    const end = Math.max(start, Math.round(from + (index + 1) * size));
    let sum = 0;
    let successes = 0;
    let failures = 0;
    let missing = 0;
    for (let minute = start; minute <= end; minute++) {
      const check = checkAt(asset, minute);
      if (check.outcome === 'success') {
        sum += check.ms ?? 0;
        successes++;
      } else if (check.outcome === 'failure') failures++;
      else missing++;
    }
    return {
      from: start,
      to: end,
      ms: successes > 0 ? Math.round(sum / successes) : undefined,
      failures,
      missing,
    };
  });
}

/** Periods in which all results are the same, to draw them as one shape. */
export function runsOf(
  asset: Asset,
  from: number,
  to: number,
): { outcome: Check['outcome']; from: number; to: number }[] {
  const runs: { outcome: Check['outcome']; from: number; to: number }[] = [];
  // Before the monitor existed, no result was missing.
  for (let minute = Math.max(from, asset.monitor?.since ?? from); minute <= to; minute++) {
    const { outcome } = checkAt(asset, minute);
    const last = runs.at(-1);
    if (last?.outcome === outcome) last.to = minute;
    else runs.push({ outcome, from: minute, to: minute });
  }
  return runs;
}

/** Successful results of 24 hours in percent. Missing results count neither way. */
export function availability(asset: Asset, minute: number): number | undefined {
  let successes = 0;
  let known = 0;
  for (let at = minute - 1439; at <= minute; at++) {
    const { outcome } = checkAt(asset, at);
    if (outcome !== 'missing') known++;
    if (outcome === 'success') successes++;
  }
  return known === 0 ? undefined : (successes / known) * 100;
}

const NOW = new Date(2026, 11, 28, 14, 32);
export const dateAt = (minute: number) => new Date(NOW.getTime() + minute * 60_000);
const two = (value: number) => String(value).padStart(2, '0');
export function clock(minute: number): string {
  const date = dateAt(minute);
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export function dayOf(days: number): { weekday: string; date: string } {
  const date = new Date(2026, 11, 28 + days);
  return {
    weekday: WEEKDAYS[date.getDay()] ?? '',
    date: `${date.getDate()} ${MONTHS[date.getMonth()]}`,
  };
}
/** The time today, and the date with the time before. */
export function moment(minute: number): string {
  const date = dateAt(minute);
  if (date.getDate() === 28 && date.getMonth() === 11) return clock(minute);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}, ${clock(minute)}`;
}
export function monthYear(minute: number): string {
  const date = dateAt(minute);
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
export function duration(minutes: number): string {
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}
export function dueLabel(dueIn: number | undefined): string {
  if (dueIn === undefined) return 'No date';
  if (dueIn < 0) return dueIn === -1 ? 'Due yesterday' : `${-dueIn} days late`;
  if (dueIn === 0) return 'Due today';
  if (dueIn === 1) return 'Due tomorrow';
  const { weekday, date } = dayOf(dueIn);
  return dueIn < 7 ? `Due ${weekday}` : `Due ${date}`;
}
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

export function describeHealth(asset: Asset, minute: number): string {
  const health = healthAt(asset, minute);
  if (health === 'NONE') return 'No monitor';
  if (health === 'DEGRADED') {
    return `${failuresInARow(asset, minute)} of ${FAILURES_TO_CONFIRM} failed`;
  }
  const check = checkAt(asset, minute);
  if (health === 'HEALTHY') return check.ms === undefined ? 'No result' : `${check.ms} ms`;
  if (health === 'DOWN') return check.outcome === 'failure' ? check.detail : 'One success';
  return asset.monitor && asset.monitor.since > minute ? 'Waiting for a check' : 'No result';
}

/** What has happened in a workspace, from the latest to the oldest. */
export interface FeedEntry {
  id: string;
  at: number;
  text: string;
  tone: 'critical' | 'working' | 'good' | 'neutral';
  incidentId?: string;
  assetId?: string;
}
export function feedOf(workspace: Workspace, minute: number): FeedEntry[] {
  const nameOf = (id: string) =>
    workspace.members.find((member) => member.id === id)?.name ?? 'A former member';
  const entries: FeedEntry[] = workspace.events.map(({ id, at, by, text }) => ({
    id,
    at,
    text: `${nameOf(by)} ${text}`,
    tone: 'neutral',
  }));
  for (const incident of workspace.incidents) {
    const asset = workspace.assets.find(({ id }) => id === incident.assetId);
    if (!asset) continue;
    const link = { incidentId: incident.id, assetId: asset.id };
    const { id, openedAt, acknowledged, resolved } = incident;
    entries.push({
      id: `${id}-open`,
      at: openedAt,
      text: `${asset.name} went down after 3 failed checks`,
      tone: 'critical',
      ...link,
    });
    if (acknowledged) {
      entries.push({
        id: `${id}-ack`,
        at: acknowledged.at,
        text: `${nameOf(acknowledged.by)} acknowledged ${asset.name}`,
        tone: 'working',
        ...link,
      });
    }
    const recovered = recoveredAt(incident, asset, minute);
    if (recovered !== undefined) {
      entries.push({
        id: `${id}-rec`,
        at: recovered,
        text: `${asset.name} answers again`,
        tone: 'good',
        ...link,
      });
    }
    if (resolved) {
      entries.push({
        id: `${id}-res`,
        at: resolved.at,
        text: `${nameOf(resolved.by)} resolved ${asset.name}`,
        tone: 'good',
        ...link,
      });
    }
  }
  return entries.filter(({ at }) => at <= minute).sort((a, b) => b.at - a.at);
}

export interface Summary {
  counts: Record<Health, number>;
  /** Services with a monitor. */
  monitored: number;
  active: number;
  unacknowledged: number;
}
export function summaryOf(workspace: Workspace, minute: number): Summary {
  const counts: Summary['counts'] = { DOWN: 0, DEGRADED: 0, UNKNOWN: 0, HEALTHY: 0, NONE: 0 };
  for (const asset of workspace.assets) counts[healthAt(asset, minute)]++;
  const states = workspace.incidents.map((incident) => incidentStateAt(incident, minute));
  return {
    counts,
    monitored: workspace.assets.length - counts.NONE,
    active: states.filter((state) => state === 'OPEN' || state === 'ACKNOWLEDGED').length,
    unacknowledged: states.filter((state) => state === 'OPEN').length,
  };
}
/** The state of a workspace in a few words. */
export function headline(workspace: Workspace, minute: number): string {
  const { counts, monitored } = summaryOf(workspace, minute);
  if (monitored === 0) return 'Nothing is monitored yet';
  const parts = [
    counts.DOWN > 0 && plural(counts.DOWN, 'service is down', 'services are down'),
    counts.DEGRADED > 0 && plural(counts.DEGRADED, 'is failing checks', 'are failing checks'),
    counts.UNKNOWN > 0 && plural(counts.UNKNOWN, 'has no results', 'have no results'),
  ].filter((part) => part !== false);
  if (parts.length === 0) {
    return monitored === 1 ? 'The service is healthy' : `All ${monitored} services are healthy`;
  }
  return parts.join(', ');
}

const byHealth = (minute: number) => (a: Asset, b: Asset) =>
  HEALTH_ORDER.indexOf(healthAt(a, minute)) - HEALTH_ORDER.indexOf(healthAt(b, minute)) ||
  a.name.localeCompare(b.name);
export const sortedByHealth = (assets: Asset[], minute: number) =>
  [...assets].sort(byHealth(minute));
