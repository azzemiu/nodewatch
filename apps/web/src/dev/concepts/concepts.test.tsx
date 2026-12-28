import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, matchRoutes } from 'react-router';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { mockFetch } from '@/test/mock-api';
import { TEAM_WORKSPACES, harbor } from './shared/data';
import { decisionsOf } from './shared/decisions';
import { healthAt, phaseOf, summaryOf } from './shared/model';

// Compiled here once, because the tests load the modules again, and that must not take their time.
beforeAll(() =>
  Promise.all([
    import('@/app/router/routes'),
    import('@/app/app'),
    import('./concepts-page'),
    import('./concept-page'),
    import('./watchline'),
    import('./caseload'),
    import('./groundplan'),
  ]),
);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function open(path: string) {
  const fetch = mockFetch(() => {
    throw new Error('The concepts must not send requests');
  });
  const { routes } = await import('@/app/router/routes');
  const { App } = await import('@/app/app');
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App router={router} />);
  await screen.findByRole('main', undefined, { timeout: 10_000 });
  return { fetch, router };
}

test('the addresses exist only in development', async () => {
  for (const [isDevelopment, paths] of [
    [true, ['dev/concepts', 'dev/concepts/:concept/:screen?']],
    [false, ['*', '*']],
  ] as const) {
    vi.stubEnv('DEV', isDevelopment);
    vi.resetModules();
    const { routes } = await import('@/app/router/routes');
    expect(matchRoutes(routes, '/dev/concepts')?.at(-1)?.route.path).toBe(paths[0]);
    expect(matchRoutes(routes, '/dev/concepts/2/tasks')?.at(-1)?.route.path).toBe(paths[1]);
  }
});

test.each(TEAM_WORKSPACES.map((workspace) => [workspace.name, workspace] as const))(
  'the sample data of %s follows the rules of the product',
  (_name, { members, assets, incidents, tasks }) => {
    const roleOf = (id: string) => members.find((member) => member.id === id)?.role;
    expect(members.filter(({ role }) => role === 'OWNER')).toHaveLength(1);
    for (const { email } of members) expect(email).toMatch(/@example\.com$/);
    for (const { ownerId } of assets) if (ownerId) expect(roleOf(ownerId)).toBeDefined();
    for (const task of tasks) {
      // Viewers cannot receive work.
      if (task.assigneeId) expect(roleOf(task.assigneeId)).toMatch(/OWNER|ADMIN|MEMBER/);
      if (task.assetId) expect(assets.some(({ id }) => id === task.assetId)).toBe(true);
      if (task.incidentId) expect(incidents.some(({ id }) => id === task.incidentId)).toBe(true);
    }
    // A service that is down has exactly one active incident.
    for (const asset of assets.filter((entry) => healthAt(entry, 0) === 'DOWN')) {
      const active = incidents.filter(
        (incident) => incident.assetId === asset.id && phaseOf(incident, asset, 0) !== 'resolved',
      );
      expect(active).toHaveLength(1);
    }
  },
);

test('decisions start with the outage that nobody has acknowledged', () => {
  const [first] = decisionsOf(harbor, 0, 'mira');
  expect(first).toMatchObject({ title: 'Scanner gateway', group: 'now', step: 'acknowledge' });
  expect(summaryOf(harbor, 0).active).toBe(3);
});

test.each([
  ['1', 'Watchline'],
  ['2', 'Caseload'],
  ['3', 'Groundplan'],
])('concept %s shows all screens and sends nothing', async (concept, name) => {
  const { fetch, router } = await open(`/dev/concepts/${concept}/overview`);
  await waitFor(() => expect(document.title).toContain(name));
  for (const page of ['assets', 'incidents', 'tasks', 'members', 'settings', 'new-workspace']) {
    await act(() => router.navigate(`/dev/concepts/${concept}/${page}`));
    expect(within(screen.getByRole('main')).getAllByRole('heading').length).toBeGreaterThan(0);
  }
  expect(fetch).not.toHaveBeenCalled();
});

test('a change stays when another concept is chosen', async () => {
  await open('/dev/concepts/2/overview');
  fireEvent.click((await screen.findAllByRole('button', { name: /^Acknowledge/ }))[0]!);
  const preview = screen.getByRole('region', { name: 'Preview controls' });
  fireEvent.click(within(preview).getByRole('button', { name: /Watchline/ }));
  await waitFor(() => expect(document.title).toContain('Watchline'));
  expect(screen.queryByRole('button', { name: /^Acknowledge/ })).toBeNull();
});

test('the comparison leads to all concepts', async () => {
  await open('/dev/concepts');
  const targets = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  for (const id of ['1', '2', '3', '4']) {
    expect(targets.some((target) => target?.startsWith(`/dev/concepts/${id}`))).toBe(true);
  }
});
