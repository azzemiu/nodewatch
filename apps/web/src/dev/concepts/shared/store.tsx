import { createContext, type ReactNode, use, useMemo, useReducer } from 'react';
import { fieldstone, ME, TEAM_WORKSPACES } from './data';
import {
  activeIncident,
  type Asset,
  type AssetKind,
  canManage,
  canManageRole,
  canWork,
  healthAt,
  type Invitation,
  recoveredAt,
  type Role,
  roleLabel,
  type Task,
  type TaskState,
  type Workspace,
  type WorkspaceEvent,
} from './model';

/** An established team, or somebody who has just registered. */
export type Scenario = 'team' | 'new';

export interface World {
  scenario: Scenario;
  minute: number;
  workspaces: Workspace[];
  /** Workspaces that the person was invited to. */
  received: { workspace: Workspace; from: string }[];
  /** Notifications up to this minute have been read. */
  readUntil: number;
  /** For identifiers. */
  created: number;
}

export type Change =
  | { type: 'acknowledge'; incidentId: string }
  | { type: 'resolve'; incidentId: string; outcome: string }
  | { type: 'assign'; taskId: string; personId: string | undefined }
  | { type: 'set-due'; taskId: string; dueIn: number | undefined }
  | { type: 'move'; taskId: string; state: TaskState }
  | { type: 'add-task'; title: string; assigneeId?: string | undefined; dueIn?: number | undefined }
  | {
      type: 'add-asset';
      name: string;
      kind: AssetKind;
      address: string;
      ownerId?: string | undefined;
      hasMonitor: boolean;
    }
  | { type: 'set-owner'; assetId: string; personId: string | undefined }
  | { type: 'set-role'; personId: string; role: Role }
  | { type: 'remove-member'; personId: string }
  | { type: 'invite'; email: string; role: Role }
  | { type: 'resend' | 'revoke'; invitationId: string }
  | { type: 'rename'; name: string };

type Action =
  | { type: 'change'; workspaceId: string; change: Change }
  | { type: 'create'; id: string; name: string }
  | { type: 'answer'; workspaceId: string; accept: boolean }
  | { type: 'next-check' }
  | { type: 'read' }
  | { type: 'restore'; world: World };

export function createWorld(scenario: Scenario): World {
  return {
    scenario,
    minute: 0,
    workspaces: scenario === 'team' ? TEAM_WORKSPACES : [],
    received:
      scenario === 'team'
        ? []
        : [
            {
              workspace: {
                ...fieldstone,
                members: fieldstone.members.filter(({ id }) => id !== ME.id),
                assets: fieldstone.assets.map((asset) =>
                  asset.ownerId === ME.id ? { ...asset, ownerId: undefined } : asset,
                ),
                tasks: fieldstone.tasks.map((task) => ({ ...task, assigneeId: undefined })),
                events: [],
              },
              from: 'Ruth Lindqvist',
            },
          ],
    readUntil: -60,
    created: 0,
  };
}

const replace = <Item extends { id: string }>(items: Item[], id: string, next: Partial<Item>) =>
  items.map((item) => (item.id === id ? { ...item, ...next } : item));

/** Applies the rules of docs/architecture.md. A change that they do not allow has no effect. */
function applyChange(workspace: Workspace, change: Change, minute: number, id: string): Workspace {
  const log = (text: string): WorkspaceEvent[] => [
    ...workspace.events,
    { id: `event-${id}`, at: minute, by: ME.id, text },
  ];
  const { role, tasks, incidents, assets, members } = workspace;
  if (!canWork(role)) return workspace;
  switch (change.type) {
    case 'acknowledge': {
      const incident = incidents.find((entry) => entry.id === change.incidentId);
      if (!incident || incident.acknowledged) return workspace;
      return {
        ...workspace,
        incidents: replace(incidents, incident.id, { acknowledged: { at: minute, by: ME.id } }),
        // The person who acknowledges takes the task if nobody has it.
        tasks: tasks.map((task) =>
          task.incidentId === incident.id && task.kind === 'PRIMARY'
            ? { ...task, state: 'IN_PROGRESS', assigneeId: task.assigneeId ?? ME.id }
            : task,
        ),
      };
    }
    case 'resolve': {
      const incident = incidents.find((entry) => entry.id === change.incidentId);
      const asset = assets.find((entry) => entry.id === incident?.assetId);
      if (!incident || !asset || recoveredAt(incident, asset, minute) === undefined) {
        return workspace;
      }
      return {
        ...workspace,
        incidents: replace(incidents, incident.id, {
          acknowledged: incident.acknowledged ?? { at: minute, by: ME.id },
          resolved: { at: minute, by: ME.id, outcome: change.outcome },
        }),
        tasks: tasks.map((task) =>
          task.incidentId === incident.id && task.kind === 'PRIMARY'
            ? { ...task, state: 'DONE', completedById: ME.id }
            : task,
        ),
      };
    }
    case 'assign':
      return {
        ...workspace,
        tasks: replace(tasks, change.taskId, { assigneeId: change.personId }),
      };
    case 'set-due':
      return { ...workspace, tasks: replace(tasks, change.taskId, { dueIn: change.dueIn }) };
    case 'move': {
      const task = tasks.find((entry) => entry.id === change.taskId);
      if (!task || (task.kind === 'PRIMARY' && change.state !== 'IN_PROGRESS')) return workspace;
      if (task.kind === 'PRIMARY' && task.incidentId) {
        // Starting the task acknowledges the incident.
        const acknowledge: Change = { type: 'acknowledge', incidentId: task.incidentId };
        return applyChange(workspace, acknowledge, minute, id);
      }
      return {
        ...workspace,
        tasks: replace(tasks, task.id, {
          state: change.state,
          completedById: change.state === 'DONE' ? ME.id : undefined,
        }),
        events: change.state === 'DONE' ? log(`finished “${task.title}”`) : workspace.events,
      };
    }
    case 'add-task': {
      const { title, assigneeId, dueIn } = change;
      const task: Task = {
        id: `task-${id}`,
        title,
        kind: 'PLANNED',
        state: 'TODO',
        assigneeId,
        dueIn,
      };
      return { ...workspace, tasks: [task, ...tasks], events: log(`added “${title}”`) };
    }
  }
  if (!canManage(role)) return workspace;
  switch (change.type) {
    case 'add-asset': {
      const { name, kind, address, ownerId, hasMonitor } = change;
      const asset: Asset = {
        id: `asset-${id}`,
        name,
        kind,
        address,
        ownerId,
        ...(hasMonitor && { monitor: { url: `https://${address}`, base: 124, since: minute + 1 } }),
      };
      return { ...workspace, assets: [...assets, asset], events: log(`added ${name}`) };
    }
    case 'set-owner':
      return {
        ...workspace,
        assets: replace(assets, change.assetId, { ownerId: change.personId }),
      };
    case 'set-role': {
      const member = members.find((entry) => entry.id === change.personId);
      if (!member || !canManageRole(role, member.role) || !canManageRole(role, change.role)) {
        return workspace;
      }
      const next = {
        ...workspace,
        members: replace(members, member.id, { role: change.role }),
        events: log(`made ${member.name} ${roleLabel(change.role)}`),
      };
      return change.role === 'VIEWER' ? withoutWorkOf(next, member.id) : next;
    }
    case 'remove-member': {
      const member = members.find((entry) => entry.id === change.personId);
      if (!member || member.id === ME.id || !canManageRole(role, member.role)) return workspace;
      return withoutWorkOf(
        {
          ...workspace,
          members: members.filter((entry) => entry !== member),
          events: log(`removed ${member.name}`),
        },
        member.id,
      );
    }
    case 'invite': {
      const invitation: Invitation = {
        id: `invitation-${id}`,
        email: change.email,
        role: change.role,
        invitedBy: ME.id,
        sentAt: minute,
        delivery: 'SENT',
      };
      return {
        ...workspace,
        invitations: [invitation, ...workspace.invitations],
        events: log(`invited ${change.email} as ${roleLabel(change.role)}`),
      };
    }
    case 'resend':
      return {
        ...workspace,
        invitations: replace(workspace.invitations, change.invitationId, {
          sentAt: minute,
          delivery: 'SENT',
        }),
      };
    case 'revoke':
      return {
        ...workspace,
        invitations: workspace.invitations.filter((entry) => entry.id !== change.invitationId),
      };
    case 'rename':
      return { ...workspace, name: change.name, events: log('renamed the workspace') };
  }
}

function withoutWorkOf(workspace: Workspace, personId: string): Workspace {
  return {
    ...workspace,
    tasks: workspace.tasks.map((task) =>
      task.assigneeId === personId && task.state !== 'DONE'
        ? { ...task, assigneeId: undefined }
        : task,
    ),
    assets: workspace.assets.map((asset) =>
      asset.ownerId === personId ? { ...asset, ownerId: undefined } : asset,
    ),
  };
}

/** The third failure in a row opens one incident with one task. */
function openIncidents(workspace: Workspace, minute: number): Workspace {
  const down = workspace.assets.filter(
    (asset) => healthAt(asset, minute) === 'DOWN' && !activeIncident(workspace, asset.id, minute),
  );
  if (down.length === 0) return workspace;
  return {
    ...workspace,
    incidents: [
      ...down.map((asset) => ({
        id: `inc-${asset.id}-${minute}`,
        assetId: asset.id,
        openedAt: minute,
      })),
      ...workspace.incidents,
    ],
    tasks: [
      ...down.map((asset): Task => ({
        id: `t-${asset.id}-${minute}`,
        title: `Restore ${asset.name}`,
        kind: 'PRIMARY',
        state: 'TODO',
        assigneeId: asset.ownerId,
        dueIn: 0,
        assetId: asset.id,
        incidentId: `inc-${asset.id}-${minute}`,
      })),
      ...workspace.tasks,
    ],
  };
}

function reduce(world: World, action: Action): World {
  const { minute, created } = world;
  switch (action.type) {
    case 'change':
      return {
        ...world,
        created: created + 1,
        workspaces: world.workspaces.map((workspace) =>
          workspace.id === action.workspaceId
            ? applyChange(workspace, action.change, minute, String(created))
            : workspace,
        ),
      };
    case 'create':
      return {
        ...world,
        workspaces: [
          ...world.workspaces,
          {
            id: action.id,
            name: action.name,
            role: 'OWNER',
            members: [{ ...ME, role: 'OWNER', joinedAt: minute }],
            invitations: [],
            assets: [],
            incidents: [],
            tasks: [],
            events: [{ id: 'created', at: minute, by: ME.id, text: 'created the workspace' }],
          },
        ],
      };
    case 'answer': {
      const offer = world.received.find(({ workspace }) => workspace.id === action.workspaceId);
      const received = world.received.filter((entry) => entry !== offer);
      if (!offer || !action.accept) return { ...world, received };
      const { workspace } = offer;
      const joined: Workspace = {
        ...workspace,
        members: [...workspace.members, { ...ME, role: workspace.role, joinedAt: minute }],
        events: [{ id: 'joined', at: minute, by: ME.id, text: 'joined as Member' }],
      };
      return { ...world, received, workspaces: [...world.workspaces, joined] };
    }
    case 'next-check':
      return {
        ...world,
        minute: minute + 1,
        workspaces: world.workspaces.map((workspace) => openIncidents(workspace, minute + 1)),
      };
    case 'read':
      return { ...world, readUntil: minute };
    case 'restore':
      return action.world;
  }
}

interface Store {
  world: World;
  dispatch: (action: Action) => void;
}
const StoreContext = createContext<Store | undefined>(undefined);

/** Local state for all concepts. Nothing is sent or stored, and a reload starts again. */
export function StoreProvider({ scenario, children }: { scenario: Scenario; children: ReactNode }) {
  const [world, dispatch] = useReducer(reduce, scenario, createWorld);
  const store = useMemo(() => ({ world, dispatch }), [world]);
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useStore(): Store {
  const store = use(StoreContext);
  if (!store) throw new Error('useStore needs a StoreProvider');
  return store;
}
