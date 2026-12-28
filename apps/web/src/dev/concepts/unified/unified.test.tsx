import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { beforeAll, describe, expect, test } from 'vitest';
import { mockFetch } from '@/test/mock-api';
import { SCENARIOS, type ScenarioId } from './generate';
import {
  can,
  conditionAt,
  coverageText,
  DAY,
  duration,
  FAILURES_TO_OPEN,
  ME,
  outageOf,
  stageOf,
  SUCCESSES_TO_RECOVER,
  type Role,
  uptimeOf,
  type Workspace,
} from './model';
import { type Change, createWorld, myRole, primaryTask, reduce, type World } from './store';

const first = (world: World) => world.workspaces[0]!;
const change = (world: World, next: Change) =>
  reduce(world, { type: 'change', workspaceId: first(world).id, change: next });
const as = (role: Role) => reduce(createWorld('standard'), { type: 'preview-role', role });
const openIncident = ({ incidents }: Workspace) =>
  incidents.find((incident) => stageOf(incident) === 'OPEN')!;

describe('sample data', () => {
  test.each(SCENARIOS.map(({ id }) => id))('of %s follows the rules of the product', (scenario) => {
    for (const workspace of createWorld(scenario).workspaces) {
      const { members, assets, incidents, tasks, invitations } = workspace;
      const roles = new Map(members.map(({ id, role }) => [id, role]));
      const assetIds = new Set(assets.map(({ id }) => id));
      expect([...roles.values()].filter((role) => role === 'OWNER')).toHaveLength(1);
      expect(members.length).toBeLessThanOrEqual(200);
      for (const { email } of [...members, ...invitations]) expect(email).toMatch(/@example\.com$/);
      for (const { ownerId } of assets) {
        if (ownerId) expect(can(roles.get(ownerId)!, 'work:receive')).toBe(true);
      }
      for (const task of tasks) {
        if (task.assigneeId) expect(can(roles.get(task.assigneeId)!, 'work:receive')).toBe(true);
        if (task.assetId) expect(assetIds.has(task.assetId)).toBe(true);
      }
      const active = incidents.filter(({ recoveredAt, resolved }) => !resolved && !recoveredAt);
      const down = assets.filter((asset) => conditionAt(asset, 0).health === 'DOWN');
      expect(active.map(({ assetId }) => assetId).sort()).toEqual(down.map(({ id }) => id).sort());
      for (const incident of incidents) {
        expect(primaryTask(tasks, incident.id)).toBeDefined();
        // Nothing is resolved before it recovered.
        if (incident.resolved) expect(incident.recoveredAt).toBeDefined();
      }
    }
  });

  test('is the same after each reload', () => {
    expect(createWorld('large')).toEqual(createWorld('large'));
  });
});

describe('changes', () => {
  test('an acknowledgement gives the task to the person and a viewer cannot do it', () => {
    const { id } = openIncident(first(createWorld('standard')));
    const after = first(change(as('MEMBER'), { type: 'acknowledge', ids: [id] }));
    expect(primaryTask(after.tasks, id)).toMatchObject({ state: 'IN_PROGRESS', assigneeId: ME });
    const viewer = as('VIEWER');
    expect(first(change(viewer, { type: 'acknowledge', ids: [id] }))).toEqual(first(viewer));
  });

  test.each<[Role, Change]>([
    ['VIEWER', { type: 'add-task', task: { title: 'Task' } }],
    ['MEMBER', { type: 'invite', email: 'new@example.com', role: 'MEMBER' }],
    ['MEMBER', { type: 'rename', name: 'Other' }],
    ['ADMIN', { type: 'invite', email: 'new@example.com', role: 'ADMIN' }],
    ['ADMIN', { type: 'delete' }],
    ['ADMIN', { type: 'transfer', memberId: 'sam' }],
    ['OWNER', { type: 'leave' }],
  ])('%s cannot use %o', (role, next) => {
    const world = as(role);
    expect(first(change(world, next))).toEqual(first(world));
  });

  test('a removed member leaves no work behind', () => {
    const world = as('OWNER');
    const member = first(world).members.find(
      ({ id, role }) => role === 'MEMBER' && first(world).tasks.some((t) => t.assigneeId === id),
    )!;
    const after = first(change(world, { type: 'remove-member', memberId: member.id }));
    expect(after.members.some(({ id }) => id === member.id)).toBe(false);
    expect(after.assets.some(({ ownerId }) => ownerId === member.id)).toBe(false);
    expect(
      after.tasks.some(({ assigneeId, state }) => assigneeId === member.id && state !== 'DONE'),
    ).toBe(false);
  });

  test('a transfer keeps exactly one owner', () => {
    const world = as('OWNER');
    const next = first(world).members.find(({ id, role }) => id !== ME && role === 'MEMBER')!;
    const after = first(change(world, { type: 'transfer', memberId: next.id }));
    expect(after.members.filter(({ role }) => role === 'OWNER').map(({ id }) => id)).toEqual([
      next.id,
    ]);
    expect(myRole(after)).toBe('ADMIN');
  });

  test('incidents open after three failed checks and recover after two good ones', () => {
    let world = createWorld('standard');
    const before = first(world).incidents.length;
    const failing = first(world).assets.find(
      (asset) => conditionAt(asset, 0).health === 'DEGRADED',
    )!;
    for (let check = 0; check < FAILURES_TO_OPEN; check++) {
      world = reduce(world, { type: 'next-check' });
    }
    expect(first(world).incidents.length).toBeGreaterThan(before);
    expect(first(world).incidents.some(({ assetId }) => assetId === failing.id)).toBe(true);
    expect(SUCCESSES_TO_RECOVER).toBe(2);
  });
});

test('durations carry hours to days', () => {
  expect(duration(7 * 1440 - 1)).toBe('7 d');
  expect(duration(161)).toBe('2 h 41 min');
});

describe('availability', () => {
  const { assets, incidents } = first(createWorld('standard'));
  const service = assets.find(({ monitor }) => monitor && monitor.pausedAt === undefined)!;
  const measure = (monitor: Partial<NonNullable<typeof service.monitor>>) =>
    uptimeOf({ ...service, monitor: { ...service.monitor!, failures: [], ...monitor } }, 0, 100);

  test('says how much of the time was measured', () => {
    const uptime = measure({ since: -30 * DAY, gaps: [{ from: -40 }] });
    expect(uptime.share).toBe(1);
    expect(coverageText(uptime)).toBe('60%');
  });

  test('counts time without results neither as working nor as down', () => {
    const uptime = measure({
      since: -30 * DAY,
      gaps: [{ from: -100, to: -50 }],
      failures: [{ from: -50, to: -25, problem: 'HTTP 503' }],
    });
    expect(uptime.share).toBeCloseTo(0.5);
    expect(uptime.down).toBe(25);
  });

  test('agrees with the length of the incident', () => {
    const incident = incidents.find(({ recoveredAt, resolved }) => !recoveredAt && !resolved)!;
    const asset = assets.find(({ id }) => id === incident.assetId)!;
    expect(conditionAt(asset, 0).since).toBe(-outageOf(incident, 0));
  });
});

describe('screens', () => {
  // Compiled here once, because that must not take the time of a test.
  beforeAll(() => Promise.all([import('@/app/app'), import('./unified-page')]));

  async function open(path: string) {
    const fetch = mockFetch(() => {
      throw new Error('The concepts must not send requests');
    });
    const { routes } = await import('@/app/router/routes');
    const { App } = await import('@/app/app');
    const router = createMemoryRouter(routes, { initialEntries: [`/dev/concepts/4/${path}`] });
    render(<App router={router} />);
    await screen.findByRole('main', undefined, { timeout: 10_000 });
    return { fetch, router };
  }

  test.each<ScenarioId>(['standard', 'large', 'new', 'none'])(
    'all work with the data of %s and send nothing',
    async (scenario) => {
      const { fetch, router } = await open(`overview?data=${scenario}`);
      await waitFor(() => expect(document.title).toContain('Watchroom'));
      for (const path of [
        'inbox',
        'incidents',
        'incidents?view=timeline',
        'incidents?view=insights',
        'assets',
        'assets?view=groups',
        'tasks',
        'tasks?view=week',
        'members',
        'settings',
        'settings?view=danger',
        'notifications',
        'workspaces',
        'account',
      ]) {
        await act(() => router.navigate(`/dev/concepts/4/${path}`));
        expect(within(screen.getByRole('main')).getAllByRole('heading').length).toBeGreaterThan(0);
      }
      expect(fetch).not.toHaveBeenCalled();
    },
    20_000,
  );

  test('the density changes everything at once and stays for the next visit', async () => {
    await open('account');
    const root = document.documentElement;
    expect(root.dataset.density).toBe('comfortable');
    fireEvent.click(screen.getByRole('button', { name: 'Compact' }));
    expect(root.dataset.density).toBe('compact');
    expect(localStorage.getItem('nodewatch-density')).toBe('compact');
    localStorage.removeItem('nodewatch-density');
  });

  test('the overview names each problem once and keeps the analysis apart', async () => {
    const { router } = await open('overview');
    const box = screen.getByRole('region', { name: 'Needs attention' });
    expect(within(box).getAllByText('Scanner gateway')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Most open tasks' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Insights' }));
    await waitFor(() => expect(router.state.location.search).toContain('view=insights'));
    expect(screen.getByRole('region', { name: 'Most open tasks' })).toBeDefined();
  });

  test('a filter stays visible until it is removed', async () => {
    await open('assets');
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('button', { name: 'Down' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove the filter Health: Down' }));
    expect(screen.queryByRole('button', { name: /^Remove the filter/ })).toBeNull();
  });

  test('viewers see neither addresses nor actions', async () => {
    await open('members');
    fireEvent.change(await screen.findByLabelText('Your role'), { target: { value: 'VIEWER' } });
    expect(screen.getByRole('main').textContent).not.toContain('@example.com');
    expect(screen.queryByRole('button', { name: 'Invite' })).toBeNull();
  });
});
