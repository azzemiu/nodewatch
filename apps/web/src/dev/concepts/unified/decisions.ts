import type { AppState } from './app';
import {
  type Asset,
  dueInText,
  dueText,
  duration,
  HEALTH,
  type Incident,
  type Invitation,
  invitationStatus,
  outageOf,
  plural,
  stageOf,
  type Task,
} from './model';

/** Something that waits for the person who looks, or that is worth watching. */
export interface Decision {
  id: string;
  group: 'now' | 'today' | 'upcoming' | 'later' | 'watching';
  title: string;
  /** For the list, in a few words. */
  hint: string;
  /** Why it is here, as a sentence that follows from a rule. */
  why: string;
  incident?: Incident;
  task?: Task;
  asset?: Asset | undefined;
  invitation?: Invitation;
}
export const DECISION_GROUPS: { id: Decision['group']; label: string }[] = [
  { id: 'now', label: 'Now' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'later', label: 'When there is time' },
  { id: 'watching', label: 'Watching' },
];

const cache = new WeakMap<object, { now: number; role: string; list: Decision[] }>();

/**
 * Sorted by rules that are written here, and by nothing else. An outage without a response comes
 * first, then what is mine, and then what has nobody.
 */
export function decisionsOf(app: AppState): Decision[] {
  const { workspace, now, role, may, me, assetOf, conditionOf, responsibleFor } = app;
  const known = cache.get(workspace);
  if (known?.now === now && known.role === role) return known.list;

  const list: Decision[] = [];
  const responds = may('incidents:respond');
  const rank = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };
  const active = workspace.incidents
    .filter((incident) => stageOf(incident) !== 'RESOLVED')
    .flatMap((incident) => {
      const asset = assetOf(incident.assetId);
      return asset ? [{ incident, asset }] : [];
    })
    .sort((a, b) => rank[a.asset.importance] - rank[b.asset.importance]);
  for (const { incident, asset } of active) {
    const stage = stageOf(incident);
    const person = responsibleFor(incident);
    const isMine = person?.id === me;
    const time = duration(outageOf(incident, now));
    const base = { id: incident.id, title: asset.name, incident, asset };
    if (stage === 'OPEN') {
      list.push({
        ...base,
        group: responds ? 'now' : 'watching',
        hint: `${incident.problem} for ${time}, no response`,
        why: isMine
          ? 'It is yours, and nobody has acknowledged it.'
          : person
            ? `${person.name} should respond, but has not acknowledged it.`
            : 'Nobody is responsible for it.',
      });
    } else if (stage === 'RECOVERED') {
      list.push({
        ...base,
        group: isMine || !person ? 'today' : 'watching',
        hint: 'Answers again, needs an outcome',
        why: `It was down for ${time} and works again. Write down what happened to close it.`,
      });
    } else {
      list.push({
        ...base,
        group: isMine ? 'now' : 'watching',
        hint: isMine
          ? `${incident.problem} for ${time}, yours`
          : `${person?.name ?? 'Nobody'} works on it`,
        why: isMine
          ? 'You acknowledged it, and it is still down.'
          : `${person?.name ?? 'Nobody'} works on it. There is nothing for you to do.`,
      });
    }
  }
  if (responds) {
    const mine = workspace.tasks
      .filter((task) => task.assigneeId === me && task.state !== 'DONE' && task.kind !== 'PRIMARY')
      .sort((a, b) => (a.dueIn ?? 999) - (b.dueIn ?? 999));
    for (const task of mine) {
      const due = task.dueIn;
      list.push({
        id: task.id,
        title: task.title,
        task,
        asset: assetOf(task.assetId),
        group: due === undefined ? 'later' : due <= 0 ? 'today' : due <= 7 ? 'upcoming' : 'later',
        hint:
          due === undefined
            ? 'Yours, no date'
            : `Yours, ${due < 0 ? dueText(due) : `due ${dueInText(due)}`}`,
        why:
          due === undefined
            ? 'It is assigned to you and has no date.'
            : due < 0
              ? `It is assigned to you and ${plural(-due, 'day')} late.`
              : `It is assigned to you and due ${dueInText(due)}.`,
      });
    }
    const free = workspace.tasks.filter(
      (task) =>
        !task.assigneeId &&
        task.state !== 'DONE' &&
        task.kind !== 'PRIMARY' &&
        (task.dueIn ?? 9) <= 1,
    );
    for (const task of free.slice(0, 4)) {
      list.push({
        id: task.id,
        title: task.title,
        task,
        asset: assetOf(task.assetId),
        group: 'today',
        hint: `Nobody has it, ${(task.dueIn ?? 0) < 0 ? dueText(task.dueIn) : `due ${dueInText(task.dueIn)}`}`,
        why: 'It is due now and nobody has taken it.',
      });
    }
  }
  if (may('members:manage')) {
    for (const invitation of workspace.invitations) {
      if (invitationStatus(invitation, now) !== 'PENDING') continue;
      if (!['FAILED', 'UNKNOWN'].includes(invitation.delivery)) continue;
      const isFailed = invitation.delivery === 'FAILED';
      list.push({
        id: invitation.id,
        title: invitation.email,
        invitation,
        group: 'later',
        hint: isFailed ? 'Invitation was not sent' : 'Invitation may not have arrived',
        why: isFailed
          ? 'The mail server refused the email. Nodewatch does not send it again by itself.'
          : 'Sending was interrupted, so nobody knows whether it arrived.',
      });
    }
  }
  if (may('assets:manage')) {
    // Monitored first, because an outage of them would reach nobody.
    const free = workspace.assets.filter(({ ownerId, monitor }) => !ownerId && monitor);
    for (const asset of free
      .filter(({ id }) => !active.some(({ asset: other }) => other.id === id))
      .slice(0, 4)) {
      list.push({
        id: asset.id,
        title: asset.name,
        asset,
        group: 'later',
        hint: 'Has no owner',
        why: 'An outage would open an incident that nobody is responsible for.',
      });
    }
  }
  for (const asset of workspace.assets) {
    const { health, finding } = conditionOf(asset);
    if (health !== 'DEGRADED' && health !== 'UNKNOWN') continue;
    if (active.some(({ asset: other }) => other.id === asset.id)) continue;
    list.push({
      id: asset.id,
      title: asset.name,
      asset,
      group: 'watching',
      hint: health === 'UNKNOWN' ? HEALTH[health] : finding,
      why:
        health === 'UNKNOWN'
          ? 'The checks return no results. That says nothing about the service itself.'
          : 'An incident opens after three failed checks in a row.',
    });
  }
  const order = DECISION_GROUPS.map(({ id }) => id);
  const seen = new Set<string>();
  const result = list
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
    .filter(({ id }) => !seen.has(id) && seen.add(id));
  cache.set(workspace, { now, role, list: result });
  return result;
}
