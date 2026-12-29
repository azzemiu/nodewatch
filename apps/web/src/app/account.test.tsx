import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { apiError, FakeAuthServer, PASSWORD } from '@/test/fake-auth-server';
import { removeLocks, stubChannels, stubLocks } from '@/test/fake-browser';
import { refuse } from '@/test/mock-api';
import { setViewportWidth } from '@/test/setup';
import { App } from './app';
import { routes } from './router/routes';

// The pages about the person, with the real routes and a fake API.

const CHANGE = 'POST /auth/change-password';
const NEXT = 'another long password';
let server: FakeAuthServer;

beforeAll(() =>
  Promise.all([
    import('@/pages/login-page'),
    import('@/pages/account/profile-page'),
    import('@/pages/account/security-page'),
    import('@/pages/account/appearance-page'),
    import('@/pages/account/invitations-page'),
    import('@/pages/account/deleted-workspaces-page'),
    import('@/pages/workspaces-page'),
    import('@/pages/overview-page'),
    import('@/layouts/account-layout'),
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
  server.users.get('alex@example.com')!.firstName = 'Alex';
});
afterEach(() => {
  removeLocks();
  expect(server.reusedTokens).toBe(0);
});

function open(path = '/app/account') {
  const own = server.rememberUser();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  return { own, router, address: () => router.state.location.pathname };
}
const press = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name }));
const section = (name: string) => screen.findByRole('heading', { level: 2, name });
const field = (name: string) => screen.findByLabelText<HTMLInputElement>(name);

async function fill(current = PASSWORD, next = NEXT, again = next) {
  fireEvent.change(await field('Current password'), { target: { value: current } });
  fireEvent.change(await field('New password'), { target: { value: next } });
  fireEvent.change(await field('Confirm new password'), { target: { value: again } });
  fireEvent.submit(screen.getByRole('form', { name: 'Change your password' }));
}

test('every page of the account opens without a workspace', async () => {
  const { address } = open();
  await section('Profile');
  await screen.findByText('January 1, 2026');
  screen.getByText('The email address cannot be changed yet.');
  const links = within(screen.getByRole('navigation', { name: 'Your account' }));
  for (const [link, title, path] of [
    ['Security', 'Password', '/security'],
    ['Appearance', 'Appearance', '/appearance'],
    ['Invitations', 'Invitations', '/invitations'],
    ['Deleted workspaces', 'Deleted workspaces', '/deleted-workspaces'],
    ['Profile', 'Profile', ''],
  ] as const) {
    fireEvent.click(links.getByRole('link', { name: link }));
    await section(title);
    expect(address()).toBe(`/app/account${path}`);
    expect(links.getByRole('link', { name: link }).getAttribute('aria-current')).toBe('page');
  }
  fireEvent.click(links.getByRole('link', { name: 'Your workspaces' }));
  await screen.findByRole('heading', { level: 1, name: 'Your workspaces' });
});

test('received invitations are explained when the address is not verified', async () => {
  server.users.get('alex@example.com')!.emailVerifiedAt = null;
  open('/app/account/invitations');
  await screen.findByText(/Verify your email address first/);
  await screen.findByRole('button', { name: 'Resend verification email' });
});

test('a received invitation can be answered here', async () => {
  const harbor = server.addWorkspace('Harbor', 'OWNER', 'robin');
  server.team.invite(harbor, 'alex@example.com');
  const { address } = open('/app/account/invitations');
  await section('You have an invitation');
  await press(/^Accept/);
  await waitFor(() => expect(address()).toBe(`/w/${harbor.id}`));
});

// The name

const RENAME = 'PATCH /auth/me';
const nameForm = () => screen.findByRole('form', { name: 'Change your name' });
async function enterName(first: string, last = 'Morgan') {
  if (!screen.queryByRole('form', { name: 'Change your name' })) await press('Edit your name');
  fireEvent.change(await field('First name'), { target: { value: first } });
  fireEvent.change(await field('Last name'), { target: { value: last } });
}
const save = async () => fireEvent.submit(await nameForm());
const accountButton = (name: string) => screen.findByRole('button', { name: `${name}, account` });

test('a new name appears everywhere, and the session stays', async () => {
  const { own } = open();
  await accountButton('Alex Morgan');
  await press('Edit your name');
  expect(document.activeElement).toBe(await field('First name'));
  await enterName('  Zoë ', 'Łuk');
  await save();
  await accountButton('Zoë Łuk');
  const edit = await screen.findByRole('button', { name: 'Edit your name' });
  expect(document.activeElement).toBe(edit);
  expect(screen.getAllByText('ZŁ').length).toBeGreaterThan(1);
  expect(screen.queryByText(/Alex/)).toBeNull();
  expect(server.last(RENAME).body).toEqual({ firstName: 'Zoë', lastName: 'Łuk' });
  expect(own.isActive).toBe(true);
});

test('the name stays until the API has confirmed it, and is sent once', async () => {
  open();
  const release = server.hold(RENAME);
  await enterName('Zoë');
  await save();
  await save();
  await screen.findByRole('button', { name: 'Saving…' });
  await accountButton('Alex Morgan');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect((await field('First name')).readOnly).toBe(true);
  release();
  await accountButton('Zoë Morgan');
  expect(server.count(RENAME)).toBe(1);
});

test('an unchanged or invalid name is not sent, and cancelling forgets it', async () => {
  open();
  await enterName(' Alex ');
  expect(screen.getByRole('button', { name: 'Save changes' }).getAttribute('aria-disabled')).toBe(
    'true',
  );
  await save();
  await enterName('  ', 'x'.repeat(101));
  await save();
  await screen.findByText('Enter your first name.');
  await screen.findByText('Use up to 100 characters.');
  expect(document.activeElement).toBe(await field('First name'));
  await press('Cancel');
  await press('Edit your name');
  expect((await field('First name')).value).toBe('Alex');
  fireEvent.keyDown(await field('First name'), { key: 'Escape' });
  await screen.findByRole('button', { name: 'Edit your name' });
  expect(server.count(RENAME)).toBe(0);
});

test('a name whose answer got lost is found, and a failure keeps the entries', async () => {
  open();
  await enterName('Zoë');
  server.plan(RENAME, refuse);
  await save();
  await screen.findByText(/nothing has changed/i);
  expect((await field('First name')).value).toBe('Zoë');
  await accountButton('Alex Morgan');
  server.processAndLose(RENAME);
  await save();
  await accountButton('Zoë Morgan');
  expect(server.count(RENAME)).toBe(2);
});

test('an unsaved name is not lost by accident, but never keeps anybody signed in', async () => {
  const { router, address } = open();
  await enterName('Zoë');
  act(() => void router.navigate('/app/account/security'));
  await screen.findByRole('alertdialog', { name: 'Leave without saving your name?' });
  await press('Keep editing');
  expect((await field('First name')).value).toBe('Zoë');
  await press('Sign out');
  await waitFor(() => expect(address()).toBe('/login'));
  expect(server.count(RENAME)).toBe(0);
});

test('an old answer does not bring the old name back', async () => {
  open();
  await enterName('Zoë');
  const release = server.hold('GET /auth/me');
  act(() => void document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await save();
  await accountButton('Zoë Morgan');
  release();
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  await accountButton('Zoë Morgan');
});

test('another tab shows the new name at once', async () => {
  open();
  await accountButton('Alex Morgan');
  server.users.get('alex@example.com')!.firstName = 'Zoë';
  new BroadcastChannel('nodewatch-auth').postMessage({ type: 'account' });
  await accountButton('Zoë Morgan');
});

// The password

test('a new password signs out everywhere, and works for the next sign-in', async () => {
  const other = server.rememberUser();
  const { own, address } = open('/app/account/security');
  await fill();
  await screen.findByText('Your password was changed. Sign in with the new one.');
  expect(address()).toBe('/login');
  expect([own.isActive, other.isActive]).toEqual([false, false]);
  expect(server.last(CHANGE).body).toEqual({ currentPassword: PASSWORD, newPassword: NEXT });
  expect(server.users.get('alex@example.com')!.password).toBe(NEXT);
});

test('wrong entries are explained at their fields', async () => {
  const { own } = open('/app/account/security');
  await fill('', NEXT, 'something else entirely');
  await screen.findByText('Enter your current password.');
  expect(server.count(CHANGE)).toBe(0);
  await fill('wrong');
  await waitFor(async () =>
    expect((await field('Current password')).getAttribute('aria-invalid')).toBe('true'),
  );
  await fill(PASSWORD, PASSWORD);
  await waitFor(async () =>
    expect((await field('New password')).getAttribute('aria-invalid')).toBe('true'),
  );
  expect(own.isActive).toBe(true);
});

test('a change whose answer got lost is found through the session', async () => {
  open('/app/account/security');
  await field('Current password');
  server.processAndLose(CHANGE);
  await fill();
  await screen.findByRole('heading', { level: 1, name: 'Sign in to Nodewatch' });
  expect(server.count(CHANGE)).toBe(1);
});

test('without a connection, the result has to be checked first', async () => {
  open('/app/account/security');
  await field('Current password');
  server.plan(CHANGE, refuse);
  server.plan('GET /auth/me', refuse);
  await fill();
  await press('Check the result');
  // It never arrived.
  expect((await field('Current password')).value).toBe('');
  await screen.findByText(/nothing has changed/i);
  expect(server.count(CHANGE)).toBe(1);
});

// Sessions

test('lists the sessions, and ends another one', async () => {
  const other = server.rememberUser();
  const { own } = open('/app/account/security');
  await screen.findByText('This session', { exact: false });
  const buttons = await screen.findAllByRole('button', { name: /^Sign out Unknown browser/ });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]!);
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /^Sign out Unknown browser/ })).toBeNull(),
  );
  expect([own.isActive, other.isActive]).toEqual([true, false]);
});

test('a session that is already over is no problem, any other failure is', async () => {
  const other = server.rememberUser();
  open('/app/account/security');
  const name = /^Sign out Unknown browser/;
  await screen.findByRole('button', { name });
  server.plan(`DELETE /auth/sessions/${other.id}`, () => apiError(500, 'INTERNAL_ERROR'));
  await press(name);
  const alerts = () => screen.getAllByRole('alert').map(({ textContent }) => textContent);
  await waitFor(() => expect(alerts().join('')).not.toBe(''));
  other.isActive = false;
  await press(name);
  await waitFor(() => expect(screen.queryByRole('button', { name })).toBeNull());
  expect(alerts().join('')).toBe('');
});

const OTHERS = 'POST /auth/logout-others';
async function signOutOthers() {
  await press('Sign out all other sessions');
  const view = within(await screen.findByRole('alertdialog'));
  view.getByText(/You stay signed in here/);
  fireEvent.click(view.getByRole('button', { name: 'Sign out other sessions' }));
  return view;
}

test('signs out all other sessions, and stays here', async () => {
  const others = [server.rememberUser(), server.rememberUser()];
  const stranger = server.rememberUser('robin');
  const { own, address } = open('/app/account/security');
  await screen.findByText(/You have 2 other sessions/);
  await signOutOthers();
  await screen.findByText('2 other sessions were signed out');
  await screen.findByText('You are only signed in here.');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sign out all other sessions' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Sign out Unknown browser/ })).toBeNull();
  expect(address()).toBe('/app/account/security');
  expect(others.map(({ isActive }) => isActive)).toEqual([false, false]);
  expect([own.isActive, stranger.isActive]).toEqual([true, true]);
  expect(server.count(OTHERS)).toBe(1);
});

test('without another session, there is nothing to sign out', async () => {
  open('/app/account/security');
  await screen.findByText('You are only signed in here.');
  expect(screen.queryByRole('button', { name: 'Sign out all other sessions' })).toBeNull();
});

test('a lost answer is checked with the list, also when somebody signs in meanwhile', async () => {
  const [before, late] = [server.rememberUser(), server.rememberUser()];
  late.isActive = false;
  open('/app/account/security');
  await screen.findByText(/You have 1 other session\./);
  server.plan(OTHERS, () => {
    before.isActive = false;
    late.isActive = true;
    return refuse();
  });
  await signOutOthers();
  await screen.findByText('All other sessions were signed out');
  await screen.findByText(/You have 1 other session\./);
  expect(late.isActive).toBe(true);
});

test('without a connection, signing out others is checked before another attempt', async () => {
  const other = server.rememberUser();
  open('/app/account/security');
  await screen.findByText(/You have 1 other session\./);
  server.plan(OTHERS, refuse);
  server.plan('GET /auth/sessions', refuse);
  const view = await signOutOthers();
  fireEvent.click(await view.findByRole('button', { name: 'Check the result' }));
  await view.findByText(/nothing has changed/i);
  expect([server.count(OTHERS), other.isActive]).toEqual([1, true]);
  fireEvent.click(view.getByRole('button', { name: 'Sign out other sessions' }));
  await screen.findByText('1 other session was signed out');
});

test('a single session whose answer got lost is not reported as a problem', async () => {
  const other = server.rememberUser();
  open('/app/account/security');
  const name = /^Sign out Unknown browser/;
  await screen.findByRole('button', { name });
  server.processAndLose(`DELETE /auth/sessions/${other.id}`);
  await press(name);
  await waitFor(() => expect(screen.queryByRole('button', { name })).toBeNull());
  expect(screen.queryByText(/got lost/)).toBeNull();
});

test('signs out everywhere after a question', async () => {
  const other = server.rememberUser();
  const { own, address } = open('/app/account/security');
  await press('Sign out everywhere');
  const view = within(await screen.findByRole('alertdialog'));
  expect(own.isActive).toBe(true);
  fireEvent.click(view.getByRole('button', { name: 'Sign out everywhere' }));
  await waitFor(() => expect(address()).toBe('/login'));
  expect([own.isActive, other.isActive]).toEqual([false, false]);
});

// Appearance

test('the sidebar and the settings share one choice', async () => {
  server.addWorkspace('Harbor');
  open('/app/account/appearance');
  const icons = await screen.findByRole<HTMLInputElement>('radio', { name: 'Icons only' });
  expect(icons.checked).toBe(false);
  fireEvent.click(icons);
  await press('Expand the sidebar');
  expect(icons.checked).toBe(false);
  // Another tab.
  const change = { key: 'nodewatch-sidebar', newValue: '{"wide":true}' };
  act(() => void window.dispatchEvent(new StorageEvent('storage', change)));
  expect(icons.checked).toBe(true);
  await screen.findByRole('button', { name: 'Expand the sidebar' });
  act(() => setViewportWidth(390));
  expect(screen.queryByRole('radio', { name: 'Icons only' })).toBeNull();
});
