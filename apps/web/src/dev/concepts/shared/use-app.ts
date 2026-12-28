import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { ME } from './data';
import { canManage, canWork, type Member, type Workspace } from './model';
import { type Change, type Scenario, useStore } from './store';

export const SCREENS = [
  'overview',
  'assets',
  'incidents',
  'tasks',
  'members',
  'settings',
  'new-workspace',
] as const;
export type Screen = (typeof SCREENS)[number];

export const CONCEPTS = [
  { id: '1', name: 'Watchline', idea: 'Organized by time' },
  { id: '2', name: 'Caseload', idea: 'Organized by decisions' },
  { id: '3', name: 'Groundplan', idea: 'Organized by place' },
  { id: '4', name: 'Watchroom', idea: 'The other three in one' },
] as const;

interface Target {
  screen?: Screen;
  item?: string | undefined;
  ws?: string;
  concept?: string;
  scenario?: Scenario;
  clean?: boolean;
  replace?: boolean;
}

/** The address holds the concept, the screen, the workspace and the open item. */
export function useAddress() {
  const params = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const concept = params['concept'] ?? '1';
  const screen = SCREENS.find((name) => name === params['screen']) ?? 'overview';
  const scenario: Scenario = search.get('data') === 'new' ? 'new' : 'team';
  const query = search.toString();

  const go = useCallback(
    ({ replace, ...target }: Target) => {
      const next = new URLSearchParams(query);
      const set = (key: string, value: string | undefined) =>
        value ? next.set(key, value) : next.delete(key);
      // An item belongs to its screen and workspace.
      set('item', target.item);
      if (target.ws) set('ws', target.ws);
      if (target.scenario) {
        set('data', target.scenario === 'new' ? 'new' : undefined);
        set('ws', undefined);
      }
      if (target.clean !== undefined) set('preview', target.clean ? 'clean' : undefined);
      const path = `/dev/concepts/${target.concept ?? concept}/${target.scenario ? 'overview' : (target.screen ?? screen)}`;
      const text = next.toString();
      void navigate(text ? `${path}?${text}` : path, {
        replace: replace ?? false,
        // The next key may already act on what is open.
        flushSync: true,
      });
    },
    [concept, navigate, query, screen],
  );
  return {
    concept,
    screen,
    item: search.get('item') ?? undefined,
    ws: search.get('ws') ?? undefined,
    scenario,
    isClean: search.get('preview') === 'clean',
    go,
  };
}

const EMPTY: Workspace = {
  id: '',
  name: '',
  role: 'VIEWER',
  members: [],
  invitations: [],
  assets: [],
  incidents: [],
  tasks: [],
  events: [],
};

/** Everything that a screen needs: the open workspace, the time, the address and changes. */
export function useApp() {
  const { world, dispatch } = useStore();
  const address = useAddress();
  const { workspaces, minute } = world;
  const open = workspaces.find(({ id }) => id === address.ws) ?? workspaces[0];
  const workspace = open ?? EMPTY;
  const { id: workspaceId, role } = workspace;

  /** With a text, the change can be undone. */
  const change = useCallback(
    (next: Change, text?: string) => {
      const before = world;
      dispatch({ type: 'change', workspaceId, change: next });
      if (!text) return;
      // Only the last change, because an older one cannot be undone on its own.
      toast(text, {
        id: 'undo',
        action: { label: 'Undo', onClick: () => dispatch({ type: 'restore', world: before }) },
      });
    },
    [dispatch, workspaceId, world],
  );
  const people = useMemo(
    () => new Map(workspace.members.map((member) => [member.id, member])),
    [workspace.members],
  );
  const personOf = (id: string | undefined): Member | undefined =>
    id === undefined ? undefined : people.get(id);

  return {
    ...address,
    world,
    dispatch,
    workspaces,
    workspace,
    /** False for somebody without a workspace. */
    hasWorkspace: open !== undefined,
    minute,
    role: role,
    canWork: canWork(role),
    canManage: canManage(role),
    change,
    personOf,
    me: ME,
  };
}
export type AppState = ReturnType<typeof useApp>;

/** One key, or two in a row such as "g t". Never while somebody types or a layer is open. */
export function useShortcuts(shortcuts: Record<string, () => void>) {
  const latest = useRef(shortcuts);
  useEffect(() => {
    latest.current = shortcuts;
  });
  useEffect(() => {
    let first = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.defaultPrevented || event.altKey) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        // Several parts of a page listen, and only one of them knows this key.
        const open = latest.current['mod+k'];
        if (open) {
          event.preventDefault();
          open();
        }
        return;
      }
      if (event.metaKey || event.ctrlKey) return;
      if (
        target.closest('input, textarea, select, [contenteditable], [role=dialog], [role=menu]')
      ) {
        return;
      }
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const action = latest.current[first ? `${first} ${key}` : key] ?? latest.current[key];
      clearTimeout(timer);
      if (!first && key === 'g') {
        first = 'g';
        timer = setTimeout(() => (first = ''), 900);
        return;
      }
      first = '';
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
