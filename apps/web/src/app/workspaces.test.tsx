import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { apiError, FakeAuthServer, PASSWORD, workspaceId } from '@/test/fake-auth-server';
import { removeLocks, setVisibility, stubChannels, stubLocks } from '@/test/fake-browser';
import { json, refuse } from '@/test/mock-api';
import { setViewportWidth } from '@/test/setup';
import { App } from './app';
import { routes } from './router/routes';

// The application for signed-in users, with the real routes and a fake API.

const LIST = 'GET /workspaces';
const CREATE = 'POST /workspaces';
const LAST = 'nodewatch-last-workspace';
const get = (id: string) => `GET /workspaces/${id}`;

let server: FakeAuthServer;
let otherTab: AuthSession;

// Compiling the pages can take longer than a query waits, when the computer is busy.
beforeAll(() =>
  Promise.all([
    import('@/pages/login-page'),
    import('@/pages/app-entry-page'),
    import('@/pages/start-page'),
    import('@/layouts/account-layout'),
    import('@/pages/account/profile-page'),
    import('@/pages/workspaces-page'),
    import('@/pages/new-workspace-page'),
    import('@/pages/overview-page'),
    import('@/layouts/workspace-settings-layout'),
    import('@/pages/workspace-settings/general-page'),
    import('@/pages/workspace-settings/roles-page'),
    import('@/pages/workspace-settings/danger-zone-page'),
    import('@/pages/account/appearance-page'),
    import('@/layouts/auth-layout'),
    import('@/layouts/workspace-layout'),
    import('@/layouts/app/app-layout'),
  ]),
);
beforeEach(() => {
  stubLocks();
  stubChannels();
  server = new FakeAuthServer();
  server.verifyAll();
  otherTab = new AuthSession(api);
});
afterEach(() => {
  otherTab.stop();
  removeLocks();
  expect(server.reusedTokens).toBe(0);
});

function open(...entries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries });
  const view = render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  return { ...view, router, address: () => router.state.location.pathname };
}

const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const follow = (name: string | RegExp) => fireEvent.click(screen.getByRole('link', { name }));
const nameField = () => screen.findByLabelText<HTMLInputElement>('Workspace name');
const comeBack = () =>
  act(() => {
    setVisibility('hidden');
    setVisibility('visible');
  });

async function create(name: string) {
  fireEvent.change(await nameField(), { target: { value: name } });
  fireEvent.submit(screen.getByRole('form', { name: 'Create a workspace' }));
}
/** Opens the menu and returns what is in it. */
async function openSwitcher() {
  click(/switch workspace|, workspaces/);
  const panel = await screen.findByRole('dialog', { name: 'Workspaces' });
  return within(panel);
}
/** An answer that arrives when the test says so. */
function delay(name: string, body: () => Response) {
  let answer!: () => void;
  server.plan(name, () => new Promise((resolve) => (answer = () => resolve(body()))));
  return () => act(async () => Promise.resolve(answer()));
}

// Where everybody arrives

test('without a workspace, the start page explains what to do', async () => {
  server.rememberUser();
  const { address } = open('/app');
  await title('Welcome, alex');
  expect(address()).toBe('/app/start');
  await nameField();
  button(/No workspace yet/);
  // Nothing that needs a workspace is offered.
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).toBeNull();
});

test('the only workspace opens at once, with the role from the API', async () => {
  const { id } = server.addWorkspace('Harbor', 'VIEWER');
  server.rememberUser();
  const { address } = open('/app');
  await title('Harbor');
  expect(address()).toBe(`/w/${id}`);
  expect(document.title).toBe('Harbor · Nodewatch');
  button(/^Harbor ?Viewer ?, switch workspace/);
  screen.getByText('Sees everything and changes nothing. Cannot receive tasks or assets.');
  // Only what the API allows.
  follow('Settings');
  await title('Settings');
  screen.getByText('The owner and admins can change the name.');
  expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
});

test('with several, the last one opens, and without one the list', async () => {
  server.addWorkspace('Harbor');
  const { id } = server.addWorkspace('Atlas', 'MEMBER');
  server.rememberUser();
  const first = open('/app');
  await title('Your workspaces');
  expect(first.address()).toBe('/app/workspaces');
  button(/^Choose a workspace/);
  follow(/^Atlas/);
  await title('Atlas');
  first.unmount();
  const second = open('/app');
  await title('Atlas');
  expect(second.address()).toBe(`/w/${id}`);
});

test('the address wins over the last workspace', async () => {
  server.addWorkspace('Harbor');
  const atlas = server.addWorkspace('Atlas');
  localStorage.setItem(LAST, JSON.stringify({ userId: 'alex', workspaceId: atlas.id }));
  server.rememberUser();
  open(`/w/${workspaceId(1)}`);
  await title('Harbor');
});

test.each([
  ['of somebody else', JSON.stringify({ userId: 'robin', workspaceId: workspaceId(2) })],
  ['that is gone', JSON.stringify({ userId: 'alex', workspaceId: workspaceId(9) })],
  ['that is damaged', '{"userId":'],
])('a last workspace %s is ignored', async (_name, stored) => {
  server.addWorkspace('Harbor');
  server.addWorkspace('Atlas');
  localStorage.setItem(LAST, stored);
  server.rememberUser();
  open('/app');
  await title('Your workspaces');
});

test('the storage contains IDs only', async () => {
  server.addWorkspace('Harbor');
  server.rememberUser();
  open('/app');
  await title('Harbor');
  expect(JSON.parse(localStorage.getItem(LAST) ?? '')).toEqual({
    userId: 'alex',
    workspaceId: workspaceId(1),
  });
  expect(JSON.stringify({ ...localStorage })).not.toMatch(/Harbor|OWNER|@/);
});

// Creating

test('a new workspace opens, is in the list and replaces the form in the history', async () => {
  server.rememberUser();
  const { address, router } = open('/status', '/app/start');
  await create('  Harbor ');
  await title('Harbor');
  expect(server.last(CREATE).body).toEqual({ name: 'Harbor' });
  expect(address()).toBe(`/w/${workspaceId(1)}`);
  button(/^Harbor ?Owner ?, switch workspace/);
  expect(document.activeElement).toBe(screen.getByRole('main'));
  await act(() => router.navigate(-1));
  await title('System Status');
});

test('names are checked before they are sent', async () => {
  server.rememberUser();
  open('/app/start');
  await create('   ');
  const field = await nameField();
  await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
  screen.getByText('Enter a name for the workspace.');
  expect(document.activeElement).toBe(field);
  await create('x'.repeat(61));
  await screen.findByText('Use up to 60 characters.');
  expect(server.count(CREATE)).toBe(0);
  await create('🚢'.repeat(60));
  await title('🚢'.repeat(60));
});

test('several clicks create one workspace', async () => {
  server.rememberUser();
  open('/app/start');
  await create('Harbor');
  fireEvent.submit(screen.getByRole('form', { name: 'Create a workspace' }));
  fireEvent.submit(screen.getByRole('form', { name: 'Create a workspace' }));
  await title('Harbor');
  expect(server.workspaces).toHaveLength(1);
});

test('when only the answer is lost, the workspace is found and not created again', async () => {
  server.rememberUser();
  server.addWorkspace('Harbor');
  open('/app/workspaces/new');
  await screen.findByRole('button', { name: /^Harbor/ });
  server.processAndLose(CREATE);
  await create('Harbor');
  await waitFor(() => expect(button(/^Harbor/)).toBeTruthy());
  await title('Harbor');
  expect(server.count(CREATE)).toBe(1);
  expect(server.workspaces).toHaveLength(2);
});

test('a request that never arrived is reported, and can be repeated by the user', async () => {
  server.rememberUser();
  open('/app/start');
  await nameField();
  server.plan(CREATE, refuse);
  await create('Harbor');
  await screen.findByText(/the workspace is not in your list/);
  expect((await nameField()).value).toBe('Harbor');
  expect(server.count(CREATE)).toBe(1);
  await create('Harbor');
  await title('Harbor');
  expect(server.workspaces).toHaveLength(1);
});

test('without any connection, the page says that the workspace may exist', async () => {
  server.rememberUser();
  open('/app/start');
  await nameField();
  server.processAndLose(CREATE);
  server.plan(LIST, refuse);
  await create('Harbor');
  // The list is loaded again later, finds the workspace, and leads to it.
  await title('Harbor');
  expect(server.count(CREATE)).toBe(1);
});

test('after too many workspaces, the button waits', async () => {
  server.rememberUser();
  server.plan(CREATE, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '120' }));
  open('/app/start');
  await create('Harbor');
  await screen.findByText('Too many attempts. Try again in 2 minutes.');
  await create('Harbor');
  expect(server.count(CREATE)).toBe(1);
});

test('an unverified address leads to the verification, and then to the form', async () => {
  server.users.get('alex@example.com')!.emailVerifiedAt = null;
  server.rememberUser();
  open('/app/workspaces/new');
  await screen.findByRole('heading', { name: 'Verify your email address first' });
  expect(screen.queryByLabelText('Workspace name')).toBeNull();
  button('Resend verification email');
  server.verifyAll();
  comeBack();
  await nameField();
});

test('when the API knows better than the page, the verification appears', async () => {
  server.rememberUser();
  open('/app/start');
  await nameField();
  server.users.get('alex@example.com')!.emailVerifiedAt = null;
  await create('Harbor');
  await screen.findByRole('heading', { name: 'Verify your email address first' });
});

// Switching

test('switching shows the other workspace with its own role, without a reload', async () => {
  server.addWorkspace('Harbor');
  server.addWorkspace('Atlas', 'VIEWER');
  server.rememberUser();
  const { address } = open(`/w/${workspaceId(1)}`);
  await title('Harbor');
  const menu = await openSwitcher();
  const current = await menu.findByRole('link', { name: /^Harbor/ });
  expect(current.getAttribute('aria-current')).toBe('true');
  expect(menu.queryByRole('searchbox')).toBeNull();
  fireEvent.click(menu.getByRole('link', { name: /^Atlas/ }));
  await title('Atlas');
  expect(address()).toBe(`/w/${workspaceId(2)}`);
  button(/^Atlas ?Viewer ?, switch workspace/);
  expect(screen.getByRole('main').textContent).not.toContain('Harbor');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('main')));
});

test('a menu that is opened before the next page is ready stays open', async () => {
  server.addWorkspace('Harbor');
  server.addWorkspace('Atlas');
  server.rememberUser();
  const { router } = open(`/w/${workspaceId(1)}`);
  await title('Harbor');
  const menu = await openSwitcher();
  const current = await menu.findByRole('link', { name: /^Harbor/ });
  await waitFor(() => expect(document.activeElement).toBe(current));
  // The page that was chosen before arrives now.
  await act(() => router.navigate(`/w/${workspaceId(2)}`));
  await title('Atlas');
  expect(screen.getByRole('dialog', { name: 'Workspaces' }).contains(document.activeElement)).toBe(
    true,
  );
});

test('answers that arrive late never replace the current workspace', async () => {
  const names = ['Alpha', 'Bravo', 'Charlie'];
  names.forEach((name) => server.addWorkspace(name));
  server.rememberUser();
  // The list never helps, so everything depends on the single requests.
  server.plan(LIST, () => new Promise(() => {}));
  const answers = names.map((name, index) =>
    delay(get(workspaceId(index + 1)), () =>
      json({
        id: workspaceId(index + 1),
        name,
        role: 'OWNER',
        permissions: ['workspace:view'],
        createdAt: '2026-01-01T12:00:00.000Z',
        updatedAt: '2026-01-01T12:00:00.000Z',
      }),
    ),
  );
  const { router } = open(`/w/${workspaceId(1)}`);
  await waitFor(() => expect(server.count(get(workspaceId(1)))).toBe(1));
  for (const number of [2, 3]) {
    await act(() => router.navigate(`/w/${workspaceId(number)}`));
    await waitFor(() => expect(server.count(get(workspaceId(number)))).toBe(1));
  }
  // Charlie, which is open, answers first, and Alpha last.
  await answers[2]!();
  await title('Charlie');
  await answers[1]!();
  await answers[0]!();
  await title('Charlie');
  expect(document.body.textContent).not.toMatch(/Alpha|Bravo/);
  // Nobody waits for them any more.
  expect(server.last(get(workspaceId(1))).init.signal?.aborted).toBe(true);
});

test('many workspaces can be searched, and the arrow keys move through them', async () => {
  for (let number = 1; number <= 9; number++) server.addWorkspace(`Site ${number}`);
  server.rememberUser();
  open(`/w/${workspaceId(1)}`);
  await title('Site 1');
  const menu = await openSwitcher();
  const search = await menu.findByRole('searchbox', { name: 'Search workspaces' });
  fireEvent.change(search, { target: { value: ' site 7' } });
  expect(menu.getAllByRole('listitem')).toHaveLength(1);
  fireEvent.keyDown(search, { key: 'ArrowDown' });
  expect(document.activeElement?.textContent).toContain('Site 7');
  fireEvent.change(search, { target: { value: 'nothing' } });
  menu.getByText('No workspace has this name.');
});

test('a list that could not be loaded can be repeated', async () => {
  server.addWorkspace('Harbor');
  server.rememberUser();
  server.plan(LIST, () => apiError(500, 'INTERNAL_ERROR'));
  open('/app/workspaces');
  await screen.findByText('Your workspaces could not be loaded');
  expect(screen.queryByText(/not in a workspace yet/)).toBeNull();
  click('Try again');
  await screen.findByRole('link', { name: /^Harbor/ });
});

// Access

test.each([
  ['an unknown workspace', workspaceId(9), 1],
  ['the workspace of somebody else', workspaceId(2), 1],
  ['an address without an ID', 'nonsense', 0],
])('%s gets the same answer', async (_name, id, requests) => {
  server.addWorkspace('Harbor');
  server.addWorkspace('Secret', 'OWNER', 'robin');
  server.rememberUser();
  const { address } = open(`/w/${id}`);
  await title('This workspace is not available');
  expect(address()).toBe(`/w/${id}`);
  expect(server.count(get(id))).toBe(requests);
  expect(document.body.textContent).not.toContain('Secret');
  expect(localStorage.getItem(LAST)).toBeNull();
  follow('Your workspaces');
  await title('Your workspaces');
});

test('IDs work in upper case', async () => {
  const id = 'abcdef00-0000-4000-8000-000000000001';
  server.workspaces.push({ id, name: 'Harbor', roles: new Map([['alex', 'OWNER']]) });
  server.rememberUser();
  open(`/w/${id.toUpperCase()}`);
  await title('Harbor');
  expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBe('page');
});

test('a workspace that is lost while it is open disappears everywhere', async () => {
  const harbor = server.addWorkspace('Harbor');
  server.addWorkspace('Atlas');
  server.rememberUser();
  open(`/w/${harbor.id}`);
  await title('Harbor');
  harbor.roles.clear();
  comeBack();
  await title('This workspace is not available');
  expect(document.body.textContent).not.toContain('Harbor');
  expect(localStorage.getItem(LAST)).toBeNull();
  const menu = await openSwitcher();
  await menu.findByRole('link', { name: /^Atlas/ });
  expect(menu.queryByRole('link', { name: /^Harbor/ })).toBeNull();
});

test('a new role is noticed when the user comes back', async () => {
  const harbor = server.addWorkspace('Harbor');
  server.rememberUser();
  const { router } = open(`/w/${harbor.id}`);
  await title('Harbor');
  await act(() => router.navigate(`/w/${harbor.id}/settings/danger-zone`));
  await screen.findByRole('button', { name: 'Delete workspace' });
  harbor.roles.set('alex', 'VIEWER');
  comeBack();
  await screen.findByRole('button', { name: /^Harbor ?Viewer/ });
  expect(screen.queryByRole('button', { name: 'Delete workspace' })).toBeNull();
});

test('a failed check keeps the page and says that it may be old', async () => {
  const harbor = server.addWorkspace('Harbor');
  server.rememberUser();
  open(`/w/${harbor.id}`);
  await title('Harbor');
  server.plan(get(harbor.id), () => apiError(500, 'INTERNAL_ERROR'));
  comeBack();
  await screen.findByText('This page may be out of date.');
  await title('Harbor');
  click('Try again');
  await waitFor(() => expect(screen.queryByText('This page may be out of date.')).toBeNull());
});

test('a workspace that could not be loaded does not sign out', async () => {
  const harbor = server.addWorkspace('Harbor');
  const session = server.rememberUser();
  server.plan(get(harbor.id), () => apiError(500, 'INTERNAL_ERROR'));
  // Otherwise the list already knows the name.
  server.plan(LIST, () => apiError(500, 'INTERNAL_ERROR'));
  open(`/w/${harbor.id}`);
  await screen.findByText('The workspace could not be loaded');
  expect(session.isActive).toBe(true);
  click('Try again');
  await title('Harbor');
});

// Accounts

test('the next account sees nothing of the one before', async () => {
  server.addWorkspace('Harbor');
  server.addWorkspace('Lagoon', 'OWNER', 'robin');
  server.rememberUser();
  const { address } = open('/app');
  await title('Harbor');
  act(() => otherTab.start());
  await waitFor(() => expect(otherTab.getState().status).toBe('authenticated'));
  await act(() => otherTab.signOut());
  await title('Sign in to Nodewatch');
  expect(localStorage.getItem(LAST)).toBeNull();
  await act(() => otherTab.signIn({ email: 'robin@example.com', password: PASSWORD }));
  await title('Lagoon');
  expect(address()).toBe(`/w/${workspaceId(2)}`);
  expect(document.body.textContent).not.toMatch(/Harbor|alex/i);
});

test('a workspace that is created while the user signs out leaves nothing behind', async () => {
  server.rememberUser();
  open('/app/start');
  await nameField();
  const answer = delay(CREATE, () =>
    json(
      {
        id: workspaceId(1),
        name: 'Harbor',
        role: 'OWNER',
        permissions: ['workspace:view'],
        createdAt: '2026-01-01T12:00:00.000Z',
        updatedAt: '2026-01-01T12:00:00.000Z',
      },
      201,
    ),
  );
  await create('Harbor');
  await waitFor(() => expect(server.count(CREATE)).toBe(1));
  act(() => otherTab.start());
  await waitFor(() => expect(otherTab.getState().status).toBe('authenticated'));
  await act(() => otherTab.signOut());
  await title('Sign in to Nodewatch');
  await answer();
  expect(localStorage.getItem(LAST)).toBeNull();
  expect(document.body.textContent).not.toContain('Harbor');
});

test('signing out in the menu of the account', async () => {
  server.addWorkspace('Harbor');
  const session = server.rememberUser();
  const { address } = open('/app');
  await title('Harbor');
  fireEvent.keyDown(await screen.findByRole('button', { name: /^alex Morgan/ }), { key: 'Enter' });
  server.plan('POST /auth/logout', refuse);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
  await screen.findByText('Signing out was not confirmed.');
  expect(session.isActive).toBe(true);
  click('Try again');
  await title('Sign in to Nodewatch');
  expect(address()).toBe('/login');
});

// The frame

test('planned pages are named, but are neither links nor buttons', async () => {
  server.addWorkspace('Harbor');
  server.rememberUser();
  open('/app');
  await title('Harbor');
  const navigation = within(screen.getByRole('navigation', { name: 'Workspace' }));
  expect(navigation.getAllByRole('link').map(({ textContent }) => textContent)).toEqual([
    'Overview',
    'Members',
  ]);
  expect(navigation.queryByRole('button')).toBeNull();
  expect(navigation.getAllByText(', planned')).toHaveLength(5);
  // Settings stand at the bottom, next to the appearance and the account.
  expect(screen.getAllByText(', planned')).toHaveLength(5);
  const settings = screen.getByRole('link', { name: 'Settings' });
  fireEvent.click(settings);
  await title('Settings');
  expect(settings.getAttribute('aria-current')).toBe('page');
  follow('Roles and permissions');
  await screen.findByRole('heading', { level: 2, name: 'Roles and permissions' });
  expect(settings.getAttribute('aria-current')).toBe('true');
  expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
});

test('the frame stays while the pages change', async () => {
  server.addWorkspace('Harbor');
  server.rememberUser();
  const { router } = open('/app');
  await title('Harbor');
  const navigation = screen.getByRole('navigation', { name: 'Workspace' });
  await act(() => router.navigate('/app/account'));
  await title('Your account');
  // The way back to the workspace stays, although the address does not name it.
  expect(screen.getByRole('navigation', { name: 'Workspace' })).toBe(navigation);
  expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
  follow('Overview');
  await title('Harbor');
});

test('the sidebar keeps its size for the next visit, for each kind of window', async () => {
  server.addWorkspace('Harbor');
  server.rememberUser();
  const { unmount } = open('/app');
  await title('Harbor');
  click('Collapse the sidebar');
  const toggle = button('Expand the sidebar');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  unmount();
  open('/app');
  await title('Harbor');
  button('Expand the sidebar');
  // Entries keep their names, and still work.
  follow('Overview');
  fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
  button('Collapse the sidebar');
  // Small windows start without the labels.
  act(() => setViewportWidth(1024));
  button('Expand the sidebar');
});

test('on phones, everything is in one menu, which closes behind a link', async () => {
  setViewportWidth(390);
  server.addWorkspace('Harbor');
  server.rememberUser();
  open('/app');
  await title('Harbor');
  expect(screen.queryByRole('button', { name: /the sidebar/ })).toBeNull();
  click('Menu');
  const menu = within(await screen.findByRole('dialog', { name: 'Menu' }));
  menu.getByRole('link', { name: 'Overview' });
  menu.getByRole('radio', { name: 'Dark' });
  menu.getByRole('button', { name: 'Sign out' });
  fireEvent.click(menu.getByRole('link', { name: 'Your account' }));
  await title('Your account');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('the density applies at once and stays', async () => {
  server.rememberUser();
  const { unmount } = open('/app/account/appearance');
  await title('Your account');
  fireEvent.click(screen.getByRole('radio', { name: 'Compact' }));
  const root = document.documentElement;
  expect(root.dataset['density']).toBe('compact');
  expect(root.dataset['frame']).toBe('app');
  unmount();
  // Public pages keep their own look.
  expect(root.dataset['frame']).toBeUndefined();
  open('/app/account/appearance');
  await title('Your account');
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Compact' }).checked).toBe(true);
});
