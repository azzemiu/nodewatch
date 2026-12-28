import {
  type Asset,
  canManage,
  canWork,
  describeHealth,
  dueLabel,
  duration,
  healthAt,
  type Incident,
  type Invitation,
  phaseOf,
  type Task,
  type Workspace,
} from './model';

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Something that waits for a person, or that is worth watching. */
export interface Decision {
  id: string;
  group: 'now' | 'today' | 'later' | 'watching';
  title: string;
  /** Why it is here, in one sentence. */
  why: string;
  /** The short form for the list. */
  hint: string;
  incident?: Incident;
  asset?: Asset | undefined;
  task?: Task;
  invitation?: Invitation;
  step?: 'acknowledge' | 'resolve' | 'take' | 'finish' | 'start' | 'own' | 'send-again';
}
export const GROUPS: { id: Decision['group']; label: string }[] = [
  { id: 'now', label: 'Now' },
  { id: 'today', label: 'Today' },
  { id: 'later', label: 'When there is time' },
  { id: 'watching', label: 'Watching' },
];

/** What a person should decide next, sorted by urgency. Everything follows from the state. */
export function decisionsOf(workspace: Workspace, minute: number, me: string): Decision[] {
  const { assets, incidents, tasks, invitations, members, role } = workspace;
  const nameOf = (id: string | undefined) =>
    id === me ? 'You' : (members.find((member) => member.id === id)?.name ?? 'Nobody');
  const assetOf = (id: string | undefined) => assets.find((asset) => asset.id === id);
  const works = canWork(role);
  const list: Decision[] = [];

  for (const incident of incidents) {
    const asset = assetOf(incident.assetId);
    if (!asset) continue;
    const phase = phaseOf(incident, asset, minute);
    const since = duration(minute - incident.openedAt);
    const base = { id: incident.id, title: asset.name, incident, asset };
    if (phase === 'open') {
      const owner = asset.ownerId ? `${nameOf(asset.ownerId)} looks after it` : 'It has no owner';
      list.push({
        ...base,
        group: works ? 'now' : 'watching',
        hint: `Down for ${since}, nobody responds`,
        why: `It went down ${since} ago and nobody has responded. ${owner}.`,
        ...(works && { step: 'acknowledge' }),
      });
    } else if (phase === 'recovered') {
      list.push({
        ...base,
        group: works ? 'now' : 'watching',
        hint: 'Answers again, needs an outcome',
        why: 'The service answers again. Write down the outcome, so that the next outage is shorter.',
        ...(works && { step: 'resolve' }),
      });
    } else if (phase === 'working') {
      list.push({
        ...base,
        group: 'watching',
        hint: `${nameOf(incident.acknowledged?.by)}, down for ${since}`,
        why: `${nameOf(incident.acknowledged?.by)} took this incident ${duration(minute - (incident.acknowledged?.at ?? minute))} ago. It is down for ${since}.`,
      });
    }
  }
  for (const asset of assets) {
    const health = healthAt(asset, minute);
    if (health === 'DEGRADED' || health === 'UNKNOWN') {
      if (asset.monitor && asset.monitor.since > minute) continue;
      list.push({
        id: asset.id,
        group: 'watching',
        title: asset.name,
        asset,
        hint: health === 'DEGRADED' ? describeHealth(asset, minute) : 'No results',
        why:
          health === 'DEGRADED'
            ? 'Its last checks failed. After three failures in a row an incident opens.'
            : 'The checks return no results, so its state is unknown. The service itself may work.',
      });
    }
  }
  if (works) {
    for (const task of tasks) {
      if (task.state === 'DONE' || task.kind === 'PRIMARY') continue;
      const due = task.dueIn ?? 99;
      const base = { id: task.id, title: task.title, task, asset: assetOf(task.assetId) };
      const isLate = due < 0;
      if (task.assigneeId === me && due <= 2) {
        const isStarted = task.state === 'IN_PROGRESS';
        list.push({
          ...base,
          group: due <= 0 ? 'today' : 'later',
          hint: `Yours, ${lower(dueLabel(task.dueIn))}`,
          why: `This is your task. ${dueLabel(task.dueIn)}.`,
          step: isStarted ? 'finish' : 'start',
        });
      } else if (!task.assigneeId && due <= 1) {
        list.push({
          ...base,
          group: 'today',
          hint: `Unassigned, ${lower(dueLabel(task.dueIn))}`,
          why: `Nobody has this task. ${dueLabel(task.dueIn)}.`,
          step: 'take',
        });
      } else if (isLate && canManage(role)) {
        list.push({
          ...base,
          group: 'today',
          hint: `${nameOf(task.assigneeId)}, ${lower(dueLabel(task.dueIn))}`,
          why: `${dueLabel(task.dueIn)}. ${nameOf(task.assigneeId)} has not started it. Agree on another day or give it to somebody else.`,
        });
      }
    }
  }
  if (canManage(role)) {
    for (const asset of assets) {
      // Who responds to an incident is decided there.
      if (asset.ownerId || list.some((entry) => entry.incident?.assetId === asset.id)) continue;
      list.push({
        id: `own-${asset.id}`,
        group: 'later',
        title: asset.name,
        asset,
        hint: 'Has no owner',
        why: 'Nobody looks after it. The owner receives the task when something breaks.',
        step: 'own',
      });
    }
    for (const invitation of invitations) {
      if (invitation.delivery !== 'UNKNOWN') continue;
      list.push({
        id: invitation.id,
        group: 'later',
        title: invitation.email,
        invitation,
        hint: 'Invitation may not have arrived',
        why: 'It is unknown whether the mail server took the invitation. Ask the person, or send it again, which replaces the link.',
        step: 'send-again',
      });
    }
  }
  const urgency = GROUPS.map(({ id }) => id);
  return list.sort((a, b) => urgency.indexOf(a.group) - urgency.indexOf(b.group));
}
