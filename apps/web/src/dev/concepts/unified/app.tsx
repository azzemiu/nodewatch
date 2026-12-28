import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { WorkspacePermission } from '@nodewatch/shared';
import { DensityProvider } from './density';
import { emptyWorkspace, SCENARIOS, type ScenarioId } from './generate';
import {
  type Asset,
  can,
  type Condition,
  conditionAt,
  countHealth,
  type Incident,
  ME,
  type Member,
  type Role,
  stageOf,
  type Target,
  type Task,
} from './model';
import {
  type Change,
  createWorld,
  myRole,
  primaryTask,
  reduce,
  StoreContext,
  useStore,
} from './store';

export const SCREENS = [
  'overview',
  'inbox',
  'notifications',
  'incidents',
  'assets',
  'tasks',
  'members',
  'settings',
  'workspaces',
  'account',
] as const;
export type Screen = (typeof SCREENS)[number];
export const PREVIEW_STATES = ['ready', 'loading', 'error', 'denied', 'stale'] as const;
export type PreviewState = (typeof PREVIEW_STATES)[number];

interface Go {
  screen?: Screen;
  item?: string | undefined;
  view?: string | undefined;
  group?: string | undefined;
  ws?: string;
  scenario?: ScenarioId;
  state?: PreviewState;
  clean?: boolean;
  replace?: boolean;
}

/** The address holds the page, its view, the open item and what the preview shows. */
export function useAddress() {
  const params = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const screen = SCREENS.find((name) => name === params['screen']) ?? 'overview';
  const query = search.toString();
  const [places, setPlaces] = useState<Record<string, Pick<Go, 'view' | 'group'>>>({});
  const placeOf = useCallback(
    (name: Screen) => {
      const { data = '', ws = '' } = Object.fromEntries(new URLSearchParams(query));
      return [data, ws, name].join('/');
    },
    [query],
  );
  const go = useCallback(
    ({ replace, ...target }: Go) => {
      const next = new URLSearchParams(query);
      const place = { view: next.get('view') ?? undefined, group: next.get('group') ?? undefined };
      const set = (key: string, value: string | undefined) =>
        value ? next.set(key, value) : next.delete(key);
      const isOther =
        (target.screen !== undefined && target.screen !== screen) || target.ws !== undefined;
      if (isOther) setPlaces((all) => ({ ...all, [placeOf(screen)]: place }));
      if (isOther || 'item' in target) set('item', target.item);
      // Another page has other views.
      if (isOther || 'view' in target) set('view', target.view);
      if (isOther || 'group' in target) set('group', target.group);
      if (target.ws) set('ws', target.ws);
      if (target.scenario) {
        for (const key of ['ws', 'item', 'state']) next.delete(key);
        set('data', target.scenario === 'standard' ? undefined : target.scenario);
      }
      if (target.state) set('state', target.state === 'ready' ? undefined : target.state);
      if (target.clean !== undefined) set('preview', target.clean ? 'clean' : undefined);
      const text = next.toString();
      void navigate(`/dev/concepts/4/${target.screen ?? screen}${text && `?${text}`}`, {
        replace: replace ?? false,
        // The next key may already act on what is open.
        flushSync: true,
      });
    },
    [navigate, placeOf, query, screen],
  );
  /** From the navigation, a page opens in the view in which it was left. Links name their view. */
  const openPage = useCallback(
    (name: Screen) => {
      if (name !== screen) go({ screen: name, ...places[placeOf(name)] });
    },
    [go, placeOf, places, screen],
  );
  return {
    screen,
    item: search.get('item') ?? undefined,
    view: search.get('view') ?? undefined,
    group: search.get('group') ?? undefined,
    ws: search.get('ws') ?? undefined,
    scenario: SCENARIOS.find(({ id }) => id === search.get('data'))?.id ?? 'standard',
    state: PREVIEW_STATES.find((state) => state === search.get('state')) ?? 'ready',
    isClean: search.get('preview') === 'clean',
    go,
    openPage,
  };
}

const NOTHING = emptyWorkspace('', '', 0);

function useAppValue() {
  const { world, dispatch } = useStore();
  const address = useAddress();
  const { now } = world;
  const workspaces = useMemo(
    () => world.workspaces.filter(({ deletedAt }) => deletedAt === undefined),
    [world.workspaces],
  );
  const open = workspaces.find(({ id }) => id === address.ws) ?? workspaces[0];
  const workspace = open ?? NOTHING;
  const { assets, incidents, tasks, members } = workspace;
  const role: Role = open ? myRole(open) : 'VIEWER';

  const people = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const assetMap = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  /** Computed once for all pages, because many of them need every asset. */
  const conditions = useMemo(
    () => new Map(assets.map((asset) => [asset.id, conditionAt(asset, now)])),
    [assets, now],
  );
  const counts = useMemo(() => countHealth(conditions.values()), [conditions]);
  const active = useMemo(
    () =>
      new Map(
        incidents
          .filter((incident) => stageOf(incident) !== 'RESOLVED')
          .map((incident) => [incident.assetId, incident]),
      ),
    [incidents],
  );
  const primary = useMemo(
    () =>
      new Map(
        tasks.filter(({ kind }) => kind === 'PRIMARY').map((task) => [task.incidentId!, task]),
      ),
    [tasks],
  );
  const load = useMemo(() => {
    const result = new Map<string, { tasks: Task[]; assets: Asset[] }>();
    const of = (id: string) => {
      const entry = result.get(id) ?? { tasks: [], assets: [] };
      result.set(id, entry);
      return entry;
    };
    for (const task of tasks) {
      if (task.assigneeId && task.state !== 'DONE') of(task.assigneeId).tasks.push(task);
    }
    for (const asset of assets) if (asset.ownerId) of(asset.ownerId).assets.push(asset);
    return result;
  }, [assets, tasks]);

  const { id: workspaceId } = workspace;
  const latest = useRef(world);
  useLayoutEffect(() => {
    latest.current = world;
  });
  /** With a text, the change can be undone. */
  const change = useCallback(
    (next: Change, text?: string) => {
      const before = latest.current;
      dispatch({ type: 'change', workspaceId, change: next });
      if (!text) return;
      // Only the last change, because an older one cannot be undone on its own.
      toast(text, {
        id: 'undo',
        action: { label: 'Undo', onClick: () => dispatch({ type: 'put-back', world: before }) },
      });
    },
    [dispatch, workspaceId],
  );
  return {
    ...address,
    world,
    dispatch,
    now,
    workspaces,
    workspace,
    hasWorkspace: open !== undefined,
    role,
    may: (permission: WorkspacePermission) => open !== undefined && can(role, permission),
    change,
    counts,
    conditions,
    active,
    load,
    me: ME,
    unread: workspace.notices.filter(({ isRead }) => !isRead).length,
    personOf: (id: string | undefined): Member | undefined =>
      id === undefined ? undefined : people.get(id),
    assetOf: (id: string | undefined): Asset | undefined =>
      id === undefined ? undefined : assetMap.get(id),
    conditionOf: (asset: Asset): Condition => conditions.get(asset.id) ?? conditionAt(asset, now),
    taskOf: (incident: Incident): Task | undefined =>
      primary.get(incident.id) ?? primaryTask(tasks, incident.id),
    /** Who works on an incident. The API stores this in its main task. */
    responsibleFor: (incident: Incident): Member | undefined => {
      const id = primary.get(incident.id)?.assigneeId;
      return id === undefined ? undefined : people.get(id);
    },
    openTarget: ({ screen, item }: Target) => address.go({ screen, item }),
  };
}
export type AppState = ReturnType<typeof useAppValue>;
const AppContext = createContext<AppState | undefined>(undefined);

export function useApp(): AppState {
  const app = use(AppContext);
  if (!app) throw new Error('useApp needs the application');
  return app;
}
function AppProvider({ children }: { children: ReactNode }) {
  return <AppContext value={useAppValue()}>{children}</AppContext>;
}
/** Local state only. Nothing is sent or stored, and a reload starts again. */
export function UnifiedStore({
  scenario,
  children,
}: {
  scenario: ScenarioId;
  children: ReactNode;
}) {
  const [world, dispatch] = useReducer(reduce, scenario, createWorld);
  const store = useMemo(() => ({ world, dispatch }), [world]);
  return (
    <StoreContext value={store}>
      <MemoryProvider>
        <DensityProvider>
          <AppProvider>{children}</AppProvider>
        </DensityProvider>
      </MemoryProvider>
    </StoreContext>
  );
}

/** Filters, sorting and recent items. They stay when somebody leaves a page and comes back. */
const MemoryContext = createContext<{
  values: Record<string, unknown>;
  set: (key: string, value: unknown) => void;
}>({ values: {}, set: () => undefined });
function MemoryProvider({ children }: { children: ReactNode }) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const set = useCallback(
    (key: string, value: unknown) => setValues((all) => ({ ...all, [key]: value })),
    [],
  );
  return (
    <MemoryContext value={useMemo(() => ({ values, set }), [values, set])}>
      {children}
    </MemoryContext>
  );
}
export function useMemory<Value>(key: string, initial: Value): [Value, (value: Value) => void] {
  const { values, set } = use(MemoryContext);
  const { workspace } = useApp();
  // Filters of one workspace mean nothing in another one.
  const name = `${workspace.id}:${key}`;
  const update = useCallback((value: Value) => set(name, value), [name, set]);
  return [(values[name] as Value | undefined) ?? initial, update];
}
