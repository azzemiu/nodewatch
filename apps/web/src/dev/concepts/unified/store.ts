import { createContext, use } from 'react';
import {
  createWorkspaces,
  emptyWorkspace,
  MY_PROFILE,
  type Received,
  type ScenarioId,
} from './generate';
import {
  type Activity,
  type Asset,
  can,
  canManageRole,
  conditionAt,
  DAY,
  FAILURES_TO_OPEN,
  type Incident,
  type Invitation,
  invitationStatus,
  ME,
  type Monitor,
  type Notice,
  type Role,
  roleLabel,
  stageOf,
  type Task,
  TASK_STATES,
  type TaskState,
  type Workspace,
} from './model';

export interface World {
  scenario: ScenarioId;
  /** Minutes since the prototype started. Only "Next check" moves it. */
  now: number;
  workspaces: Workspace[];
  received: Received[];
  /** For new IDs. */
  count: number;
}
export type AssetInput = Pick<Asset, 'name' | 'kind' | 'address' | 'importance' | 'site'> & {
  ownerId?: string | undefined;
  monitor?: Pick<Monitor, 'url' | 'interval' | 'timeout' | 'expected'> | undefined;
};
export type TaskInput = Pick<Task, 'title'> & Partial<Task>;

/** A change of one workspace. The reducer checks the role again, like the API. */
export type Change =
  | { type: 'acknowledge'; ids: string[] }
  | { type: 'resolve'; id: string; outcome: string; followUp?: string | undefined }
  | { type: 'assign-incident'; id: string; to: string | undefined }
  | { type: 'comment'; on: 'incident' | 'task'; id: string; text: string }
  | { type: 'delete-comment'; on: 'incident' | 'task'; id: string; commentId: string }
  | { type: 'add-task'; task: TaskInput }
  | { type: 'edit-task'; id: string; next: Partial<Task>; what: string }
  | { type: 'move-task'; id: string; to: TaskState }
  | { type: 'add-asset'; asset: AssetInput }
  | { type: 'edit-asset'; id: string; asset: AssetInput }
  | { type: 'own-asset'; id: string; to: string | undefined }
  | { type: 'pause'; id: string; isPaused: boolean }
  | { type: 'invite'; email: string; role: Invitation['role'] }
  | { type: 'resend'; id: string }
  | { type: 'revoke'; id: string }
  | { type: 'set-role'; memberId: string; role: Role }
  | { type: 'remove-member'; memberId: string }
  | { type: 'transfer'; memberId: string }
  | { type: 'rename'; name: string }
  | { type: 'delete' }
  | { type: 'restore' }
  | { type: 'leave' }
  | { type: 'read'; id: string; isRead: boolean }
  | { type: 'read-all' };

export type Action =
  | { type: 'change'; workspaceId: string; change: Change }
  | { type: 'create'; id: string; name: string }
  | { type: 'answer'; id: string; accept: boolean }
  | { type: 'next-check' }
  /** Only for the preview. In the product, nobody changes their own role. */
  | { type: 'preview-role'; role: Role }
  | { type: 'reset'; scenario: ScenarioId }
  | { type: 'put-back'; world: World };

export const createWorld = (scenario: ScenarioId): World => ({
  scenario,
  now: 0,
  count: 0,
  ...createWorkspaces(scenario),
});

export const myRole = ({ members }: Workspace): Role =>
  members.find(({ id }) => id === ME)?.role ?? 'VIEWER';
export const primaryTask = (tasks: Task[], incidentId: string) =>
  tasks.find((task) => task.incidentId === incidentId && task.kind === 'PRIMARY');

const patch = <Item extends { id: string }>(items: Item[], id: string, next: Partial<Item>) =>
  items.map((item) => (item.id === id ? { ...item, ...next } : item));

/** Gives back all work of somebody who leaves or becomes a viewer. */
const withoutWork = (workspace: Workspace, memberId: string): Workspace => ({
  ...workspace,
  assets: workspace.assets.map((asset) =>
    asset.ownerId === memberId ? { ...asset, ownerId: undefined } : asset,
  ),
  tasks: workspace.tasks.map((task) =>
    task.assigneeId === memberId && task.state !== 'DONE'
      ? { ...task, assigneeId: undefined }
      : task,
  ),
});

function moveTask(workspace: Workspace, task: Task, to: TaskState, now: number): Workspace {
  const incident = workspace.incidents.find(({ id }) => id === task.incidentId);
  // The task of an incident ends with the incident, not before it.
  if (task.kind === 'PRIMARY' && (to === 'DONE' || task.state === 'DONE')) return workspace;
  return {
    ...workspace,
    tasks: patch(workspace.tasks, task.id, {
      state: to,
      completed: to === 'DONE' ? { at: now, by: ME } : undefined,
    }),
    // Starting the task of an incident is the same as acknowledging it.
    incidents:
      incident && task.kind === 'PRIMARY' && to === 'IN_PROGRESS' && !incident.acknowledged
        ? patch(workspace.incidents, incident.id, { acknowledged: { at: now, by: ME } })
        : workspace.incidents,
  };
}

function apply(workspace: Workspace, change: Change, now: number, id: string): Workspace {
  const role = myRole(workspace);
  const { assets, incidents, tasks, members, invitations } = workspace;
  const nameOf = (memberId: string | undefined) =>
    members.find((member) => member.id === memberId)?.name ?? 'nobody';
  const log = (text: string, target?: Activity['target']) => ({
    activity: [{ id: `act-${id}`, at: now, by: ME, text, target }, ...workspace.activity],
  });
  const works = can(role, 'tasks:write');
  switch (change.type) {
    case 'acknowledge': {
      if (!can(role, 'incidents:respond')) return workspace;
      const open = incidents.filter(
        (incident) =>
          change.ids.includes(incident.id) && !incident.acknowledged && !incident.resolved,
      );
      if (open.length === 0) return workspace;
      const ids = new Set(open.map((incident) => incident.id));
      const name = assets.find((asset) => asset.id === open[0]!.assetId)?.name ?? '';
      return {
        ...workspace,
        incidents: incidents.map((incident) =>
          ids.has(incident.id) ? { ...incident, acknowledged: { at: now, by: ME } } : incident,
        ),
        tasks: tasks.map((task) =>
          task.kind === 'PRIMARY' && ids.has(task.incidentId!)
            ? { ...task, state: 'IN_PROGRESS', assigneeId: task.assigneeId ?? ME }
            : task,
        ),
        ...log(
          open.length === 1 ? `acknowledged ${name}` : `acknowledged ${open.length} incidents`,
          { screen: 'incidents', item: open[0]!.id },
        ),
      };
    }
    case 'resolve': {
      const incident = incidents.find((entry) => entry.id === change.id);
      const asset = assets.find((entry) => entry.id === incident?.assetId);
      if (!incident || !asset || !can(role, 'incidents:respond')) return workspace;
      if (stageOf(incident) !== 'RECOVERED') return workspace;
      return {
        ...workspace,
        incidents: patch(incidents, incident.id, {
          acknowledged: incident.acknowledged ?? { at: now, by: ME },
          resolved: { at: now, by: ME, outcome: change.outcome },
        }),
        tasks: [
          ...tasks.map((task) =>
            task.kind === 'PRIMARY' && task.incidentId === incident.id
              ? { ...task, state: 'DONE' as const, completed: { at: now, by: ME } }
              : task,
          ),
          ...(change.followUp
            ? [
                {
                  id: `T-${tasks.length + 1}`,
                  title: change.followUp,
                  kind: 'FOLLOW_UP' as const,
                  state: 'TODO' as const,
                  priority: 'NORMAL' as const,
                  assigneeId: ME,
                  dueIn: 7,
                  assetId: asset.id,
                  incidentId: incident.id,
                  labels: [],
                  comments: [],
                  createdAt: now,
                },
              ]
            : []),
        ],
        ...log(`resolved ${asset.name}`, { screen: 'incidents', item: incident.id }),
      };
    }
    case 'assign-incident': {
      const task = primaryTask(tasks, change.id);
      if (!task || !works) return workspace;
      return apply(
        workspace,
        { type: 'edit-task', id: task.id, next: { assigneeId: change.to }, what: 'assignee' },
        now,
        id,
      );
    }
    case 'comment': {
      if (!can(role, 'comments:write')) return workspace;
      const comment = { id: `com-${id}`, by: ME, at: now, text: change.text };
      const add = <Item extends Incident | Task>(items: Item[]) =>
        items.map((item) =>
          item.id === change.id ? { ...item, comments: [...item.comments, comment] } : item,
        );
      return change.on === 'incident'
        ? { ...workspace, incidents: add(incidents) }
        : { ...workspace, tasks: add(tasks) };
    }
    case 'delete-comment': {
      const drop = <Item extends Incident | Task>(items: Item[]) =>
        items.map((item) =>
          item.id === change.id
            ? {
                ...item,
                comments: item.comments.filter(
                  (comment) =>
                    comment.id !== change.commentId ||
                    (comment.by !== ME && !can(role, 'comments:moderate')),
                ),
              }
            : item,
        );
      return change.on === 'incident'
        ? { ...workspace, incidents: drop(incidents) }
        : { ...workspace, tasks: drop(tasks) };
    }
    case 'add-task': {
      if (!works) return workspace;
      const task: Task = {
        kind: 'PLANNED',
        state: 'TODO',
        priority: 'NORMAL',
        labels: [],
        comments: [],
        createdAt: now,
        ...change.task,
        id: `T-${tasks.length + 1}`,
      };
      return {
        ...workspace,
        tasks: [...tasks, task],
        ...log(`added “${task.title}”`, { screen: 'tasks', item: task.id }),
      };
    }
    case 'edit-task': {
      const task = tasks.find((entry) => entry.id === change.id);
      if (!task || !works) return workspace;
      const text =
        'assigneeId' in change.next
          ? `gave “${task.title}” to ${nameOf(change.next.assigneeId)}`
          : `changed the ${change.what} of “${task.title}”`;
      return {
        ...workspace,
        tasks: patch(tasks, task.id, change.next),
        ...log(text, { screen: 'tasks', item: task.id }),
      };
    }
    case 'move-task': {
      const task = tasks.find((entry) => entry.id === change.id);
      if (!task || !works || task.state === change.to) return workspace;
      const next = moveTask(workspace, task, change.to, now);
      if (next === workspace) return workspace;
      const label = TASK_STATES.find((state) => state.id === change.to)!.label;
      return {
        ...next,
        ...log(`moved “${task.title}” to ${label}`, { screen: 'tasks', item: task.id }),
      };
    }
    case 'add-asset': {
      if (!can(role, 'assets:manage')) return workspace;
      const { monitor, ...rest } = change.asset;
      const asset: Asset = {
        ...rest,
        id: `asset-${id}`,
        monitor: monitor && {
          ...monitor,
          base: 120,
          since: now + 1,
          failures: [],
          gaps: [],
          slow: [],
        },
      };
      return {
        ...workspace,
        assets: [asset, ...assets],
        ...log(`added ${asset.name}`, { screen: 'assets', item: asset.id }),
      };
    }
    case 'edit-asset': {
      const asset = assets.find((entry) => entry.id === change.id);
      if (!asset || !can(role, 'assets:manage')) return workspace;
      const { monitor, ...rest } = change.asset;
      return {
        ...workspace,
        assets: patch(assets, asset.id, {
          ...rest,
          monitor: monitor && {
            base: 120,
            since: now + 1,
            failures: [],
            gaps: [],
            slow: [],
            ...asset.monitor,
            ...monitor,
          },
        }),
        ...log(`edited ${rest.name}`, { screen: 'assets', item: asset.id }),
      };
    }
    case 'own-asset': {
      const asset = assets.find((entry) => entry.id === change.id);
      if (!asset || !can(role, 'assets:manage')) return workspace;
      return {
        ...workspace,
        assets: patch(assets, asset.id, { ownerId: change.to }),
        ...log(`made ${nameOf(change.to)} the owner of ${asset.name}`, {
          screen: 'assets',
          item: asset.id,
        }),
      };
    }
    case 'pause': {
      const asset = assets.find((entry) => entry.id === change.id);
      if (!asset?.monitor || !can(role, 'monitors:manage')) return workspace;
      const { pausedAt, gaps } = asset.monitor;
      return {
        ...workspace,
        assets: patch(assets, asset.id, {
          monitor: change.isPaused
            ? { ...asset.monitor, pausedAt: now }
            : {
                ...asset.monitor,
                pausedAt: undefined,
                // Nothing was measured during the pause, and it must stay visible.
                gaps: pausedAt === undefined ? gaps : [...gaps, { from: pausedAt, to: now }],
              },
        }),
        ...log(`${change.isPaused ? 'paused' : 'resumed'} the checks of ${asset.name}`, {
          screen: 'assets',
          item: asset.id,
        }),
      };
    }
    case 'invite': {
      if (!canManageRole(role, change.role)) return workspace;
      return {
        ...workspace,
        invitations: [
          {
            id: `inv-${id}`,
            email: change.email,
            role: change.role,
            invitedBy: ME,
            sentAt: now,
            delivery: 'PENDING',
          },
          ...invitations,
        ],
        ...log(`invited somebody as ${roleLabel(change.role)}`),
      };
    }
    case 'resend': {
      const invitation = invitations.find((entry) => entry.id === change.id);
      if (!invitation || !canManageRole(role, invitation.role)) return workspace;
      return {
        ...workspace,
        invitations: patch(invitations, change.id, {
          sentAt: now,
          delivery: 'PENDING',
          invitedBy: ME,
        }),
        ...log('sent an invitation again'),
      };
    }
    case 'revoke': {
      const invitation = invitations.find((entry) => entry.id === change.id);
      if (!invitation || !canManageRole(role, invitation.role)) return workspace;
      return {
        ...workspace,
        invitations: patch(invitations, change.id, { answer: 'REVOKED' }),
        ...log('revoked an invitation'),
      };
    }
    case 'set-role': {
      const member = members.find((entry) => entry.id === change.memberId);
      if (!member || member.id === ME) return workspace;
      if (!canManageRole(role, member.role) || !canManageRole(role, change.role)) return workspace;
      const next = {
        ...workspace,
        members: patch(members, member.id, { role: change.role }),
        ...log(`made ${member.name} ${roleLabel(change.role)}`, {
          screen: 'members',
          item: member.id,
        }),
      };
      return change.role === 'VIEWER' ? withoutWork(next, member.id) : next;
    }
    case 'remove-member': {
      const member = members.find((entry) => entry.id === change.memberId);
      if (!member || member.id === ME || !canManageRole(role, member.role)) return workspace;
      return {
        ...withoutWork(workspace, member.id),
        members: members.filter((entry) => entry !== member),
        ...log(`removed ${member.name}`),
      };
    }
    case 'transfer': {
      if (!can(role, 'ownership:transfer') || change.memberId === ME) return workspace;
      return {
        ...workspace,
        members: members.map((member) =>
          member.id === change.memberId
            ? { ...member, role: 'OWNER' }
            : member.id === ME
              ? { ...member, role: 'ADMIN' }
              : member,
        ),
        ...log(`made ${nameOf(change.memberId)} the owner`),
      };
    }
    case 'rename':
      return can(role, 'workspace:manage')
        ? { ...workspace, name: change.name, ...log(`renamed the workspace to ${change.name}`) }
        : workspace;
    case 'delete':
      return can(role, 'workspace:delete')
        ? {
            ...workspace,
            deletedAt: now,
            // Restoring does not bring them back.
            invitations: invitations.map((invitation) =>
              invitationStatus(invitation, now) === 'PENDING'
                ? { ...invitation, answer: 'REVOKED' }
                : invitation,
            ),
          }
        : workspace;
    case 'restore':
      return role === 'OWNER' ? { ...workspace, deletedAt: undefined } : workspace;
    case 'leave':
      return workspace;
    case 'read':
      return {
        ...workspace,
        notices: patch(workspace.notices, change.id, { isRead: change.isRead }),
      };
    case 'read-all':
      return {
        ...workspace,
        notices: workspace.notices.map((notice) => ({ ...notice, isRead: true })),
      };
  }
}

/** The results of one more minute: new incidents, recoveries and sent invitations. */
function advance(workspace: Workspace, now: number, count: number): Workspace {
  if (workspace.deletedAt !== undefined) return workspace;
  const incidents = [...workspace.incidents];
  const tasks = [...workspace.tasks];
  const activity = [...workspace.activity];
  const notices = [...workspace.notices];
  const tell = (notice: Omit<Notice, 'id' | 'at' | 'isRead'>) =>
    notices.unshift({
      ...notice,
      id: `new-${count}-${notices.length}`,
      at: now,
      isRead: false,
    });
  const assets = workspace.assets.map((asset) => {
    const { monitor } = asset;
    if (!monitor || monitor.pausedAt !== undefined) return asset;
    const index = incidents.findIndex(
      (incident) => incident.assetId === asset.id && !incident.resolved,
    );
    const active = incidents[index];
    const failure = monitor.failures.find(({ to }) => to === undefined);
    if (failure && !active && now - failure.from >= FAILURES_TO_OPEN - 1) {
      const id = `INC-${100 + incidents.length}`;
      incidents.unshift({
        id,
        assetId: asset.id,
        problem: failure.problem,
        openedAt: now,
        comments: [],
      });
      tasks.push({
        id: `T-${tasks.length + 1}`,
        title: `Restore ${asset.name}`,
        kind: 'PRIMARY',
        state: 'TODO',
        priority: asset.importance === 'CRITICAL' ? 'URGENT' : asset.importance,
        assigneeId: asset.ownerId,
        dueIn: 0,
        assetId: asset.id,
        incidentId: id,
        labels: [],
        comments: [],
        createdAt: now,
      });
      const target = { screen: 'incidents', item: id } as const;
      const text = `${asset.name} went down: ${failure.problem}`;
      activity.unshift({ id: `act-${count}-${id}`, at: now, text, target });
      tell({ type: 'OUTAGE', title: `${asset.name} is down`, text: failure.problem, target });
    }
    // Acknowledged services come back after three minutes, so that everything can be tried.
    if (
      failure &&
      active?.acknowledged &&
      active.recoveredAt === undefined &&
      now - active.acknowledged.at >= 3 &&
      active.acknowledged.at >= 0
    ) {
      incidents[index] = { ...active, recoveredAt: now };
      const target = { screen: 'incidents', item: active.id } as const;
      activity.unshift({
        id: `act-${count}-${active.id}`,
        at: now,
        text: `${asset.name} answers again`,
        target,
      });
      tell({
        type: 'RECOVERY',
        title: `${asset.name} answers again`,
        text: 'The outcome is not written down yet',
        target,
      });
      return {
        ...asset,
        monitor: {
          ...monitor,
          failures: monitor.failures.map((span) =>
            span === failure ? { ...span, to: now - 1 } : span,
          ),
        },
      };
    }
    return asset;
  });
  return {
    ...workspace,
    assets,
    incidents,
    tasks,
    activity,
    notices,
    invitations: workspace.invitations.map((invitation) =>
      invitation.delivery === 'PENDING' && !invitation.answer
        ? { ...invitation, delivery: 'SENT' }
        : invitation,
    ),
  };
}

export function reduce(world: World, action: Action): World {
  const { now, workspaces } = world;
  switch (action.type) {
    case 'change': {
      const { change, workspaceId } = action;
      if (change.type === 'leave') {
        return {
          ...world,
          workspaces: workspaces.filter(
            (workspace) => workspace.id !== workspaceId || myRole(workspace) === 'OWNER',
          ),
        };
      }
      return {
        ...world,
        count: world.count + 1,
        workspaces: workspaces.map((workspace) =>
          workspace.id === workspaceId
            ? apply(workspace, change, now, String(world.count))
            : workspace,
        ),
      };
    }
    case 'create':
      return { ...world, workspaces: [...workspaces, emptyWorkspace(action.id, action.name, now)] };
    case 'answer': {
      const offer = world.received.find(({ id }) => id === action.id);
      if (!offer) return world;
      const joined: Workspace = {
        ...offer.workspace,
        members: [...offer.workspace.members, { ...MY_PROFILE, role: offer.role, joinedAt: now }],
        activity: [{ id: 'joined', at: now, by: ME, text: 'joined' }, ...offer.workspace.activity],
      };
      return {
        ...world,
        received: world.received.filter((entry) => entry !== offer),
        workspaces: action.accept ? [...workspaces, joined] : workspaces,
      };
    }
    case 'next-check':
      return {
        ...world,
        now: now + 1,
        count: world.count + 1,
        workspaces: workspaces.map((workspace) => advance(workspace, now + 1, world.count)),
      };
    case 'preview-role': {
      const [first, ...rest] = workspaces;
      if (!first) return world;
      const old = myRole(first);
      if (old === action.role) return world;
      const other = first.members.find(({ id }) => id !== ME);
      const members = first.members.map((member) => {
        if (member.id === ME) return { ...member, role: action.role };
        // Every workspace has exactly one owner.
        if (action.role === 'OWNER' && member.role === 'OWNER') {
          return { ...member, role: 'ADMIN' as const };
        }
        if (old === 'OWNER' && member === other) return { ...member, role: 'OWNER' as const };
        return member;
      });
      if (old === 'OWNER' && !other) return world;
      const next = { ...first, members };
      return {
        ...world,
        workspaces: [action.role === 'VIEWER' ? withoutWork(next, ME) : next, ...rest],
      };
    }
    case 'reset':
      return createWorld(action.scenario);
    case 'put-back':
      return action.world;
  }
}

/** Whether the next checks can change something, for the hint of the preview. */
export const canRestore = ({ deletedAt }: Workspace, now: number) =>
  deletedAt !== undefined && now < deletedAt + 30 * DAY;
export const isBroken = (asset: Asset, now: number) =>
  ['DOWN', 'DEGRADED', 'UNKNOWN'].includes(conditionAt(asset, now).health);

export interface Store {
  world: World;
  dispatch: (action: Action) => void;
}
export const StoreContext = createContext<Store | undefined>(undefined);
export function useStore(): Store {
  const store = use(StoreContext);
  if (!store) throw new Error('useStore needs a store');
  return store;
}
