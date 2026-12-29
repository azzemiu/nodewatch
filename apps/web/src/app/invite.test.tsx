import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { toast } from 'sonner';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { forgetLinkToken, readLinkToken, takeLinkToken } from '@/lib/link-token';
import { apiError, FakeAuthServer, PASSWORD } from '@/test/fake-auth-server';
import { removeLocks, setVisibility, stubChannels, stubLocks } from '@/test/fake-browser';
import type { FakeInvitation, FakeWorkspace } from '@/test/fake-team';
import { refuse } from '@/test/mock-api';
import { App } from './app';
import { routes } from './router/routes';

// Being invited, with and without the link, with the real routes and a fake API.

const PREVIEW = 'POST /invitations/preview';
const RECEIVED = 'GET /invitations';
let server: FakeAuthServer;
let harbor: FakeWorkspace;
let otherTab: AuthSession;

beforeAll(() =>
  Promise.all([
    import('@/pages/login-page'),
    import('@/pages/register-page'),
    import('@/pages/invite-page'),
    import('@/pages/app-entry-page'),
    import('@/pages/start-page'),
    import('@/pages/workspaces-page'),
    import('@/pages/overview-page'),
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
  harbor = server.addWorkspace('Harbor', 'OWNER', 'ann');
  otherTab = new AuthSession(api);
});
afterEach(() => {
  otherTab.stop();
  toast.dismiss();
  forgetLinkToken();
  removeLocks();
  expect(server.reusedTokens).toBe(0);
  window.history.replaceState(null, '', '/');
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  return { router, address: () => router.state.location.pathname + router.state.location.search };
}
/** Follows the link in the email, as the browser does. */
function follow(token: string) {
  window.history.replaceState(null, '', `/invite?token=${token}`);
  takeLinkToken();
  expect(window.location.search).toBe('');
  return open('/invite');
}
const invite = (change?: Partial<FakeInvitation>): FakeInvitation =>
  server.team.invite(harbor, 'alex@example.com', change);
const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const link = async (name: string) => fireEvent.click(await screen.findByRole('link', { name }));
const comeBack = () =>
  act(() => {
    setVisibility('hidden');
    setVisibility('visible');
  });
async function signIn(email = 'alex@example.com') {
  await title('Sign in to Nodewatch');
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: PASSWORD } });
  fireEvent.submit(screen.getByRole('form', { name: 'Sign in' }));
}
const accept = ({ id }: FakeInvitation) => `POST /invitations/${id}/accept`;
const decline = ({ id }: FakeInvitation) => `POST /invitations/${id}/decline`;
const token = () => readLinkToken('/invite');

// The link

test('opening the link shows the invitation and changes nothing', async () => {
  const one = invite({ role: 'VIEWER' });
  const { address } = follow(one.token);
  await title('Join Harbor');
  screen.getByText('Ann Example invited you to this workspace.');
  screen.getByText('Viewer');
  screen.getByText('January 8, 2030');
  await screen.findByRole('link', { name: 'Sign in to accept' });
  expect(server.last(PREVIEW).body).toEqual({ token: one.token });
  expect(one.status).toBe('PENDING');
  expect(server.count(PREVIEW)).toBe(1);
  expect(address()).toBe('/invite');
  // The secret is nowhere that somebody else could read.
  const seen = document.documentElement.innerHTML + JSON.stringify({ ...localStorage });
  expect(seen + JSON.stringify({ ...sessionStorage })).not.toContain(one.token);
});

test('somebody without a session signs in, comes back and accepts', async () => {
  const one = invite();
  const { address } = follow(one.token);
  await link('Sign in to accept');
  await title('Sign in to Nodewatch');
  expect(address()).toBe('/login?returnTo=%2Finvite');
  await signIn();
  await click('Accept');
  await title('Harbor');
  await screen.findByText('You joined Harbor');
  screen.getByText('Your role is Member.');
  expect(server.last(accept(one)).body).toEqual({ token: one.token });
  expect(address()).toBe(`/w/${harbor.id}`);
  expect(token()).toBeUndefined();
  screen.getByRole('button', { name: /^Harbor ?Member/ });
});

test('a new person can register, and the link waits in this tab until the address is verified', async () => {
  const one = server.team.invite(harbor, 'nia@example.com');
  const { router, address } = follow(one.token);
  await link('Create an account');
  await title('Create your account');
  expect(address()).toBe('/register?returnTo=%2Finvite');
  // What the form does, which has tests of its own.
  server.users.set('nia@example.com', {
    id: 'nia',
    firstName: 'Nia',
    lastName: 'Morgan',
    password: PASSWORD,
    emailVerifiedAt: null,
  });
  await act(() => router.navigate('/login?returnTo=%2Finvite'));
  await signIn('nia@example.com');
  await screen.findByRole('heading', { name: 'Verify your email address first' });
  expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  server.verifyAll();
  comeBack();
  await click('Accept');
  await title('Harbor');
});

test('several clicks and a lost answer lead to one membership', async () => {
  const one = invite();
  server.rememberUser();
  follow(one.token);
  const button = await screen.findByRole('button', { name: 'Accept' });
  server.processAndLose(accept(one));
  fireEvent.click(button);
  fireEvent.click(button);
  await screen.findByText(/You can safely try again/);
  expect(server.count(accept(one))).toBe(1);
  // Kept, because the answer is unknown.
  expect(token()).toBe(one.token);
  fireEvent.click(button);
  await title('Harbor');
  expect(token()).toBeUndefined();
});

test('declining asks once more, and forgets the link', async () => {
  const one = invite();
  server.rememberUser();
  follow(one.token);
  await click('Decline');
  const dialog = within(await screen.findByRole('alertdialog'));
  expect(one.status).toBe('PENDING');
  fireEvent.click(dialog.getByRole('button', { name: 'Decline invitation' }));
  await title('Invitation declined');
  expect(server.last(decline(one)).body).toEqual({ token: one.token });
  expect(token()).toBeUndefined();
  expect(harbor.roles.has('alex')).toBe(false);
});

test.each([
  ['ACCEPTED', 'Already accepted'],
  ['DECLINED', 'Invitation declined'],
  ['REVOKED', 'Invitation revoked'],
  ['EXPIRED', 'Invitation expired'],
] as const)('a link that was %s explains itself', async (status, text) => {
  const one = invite({ status });
  follow(one.token);
  await title(text);
  expect(token()).toBeUndefined();
  expect(document.body.textContent).not.toContain('Harbor');
  await link('Sign in');
  await title('Sign in to Nodewatch');
});

test('an unknown or replaced link, and one of a deleted workspace, are the same', async () => {
  follow('something');
  await title('This link doesn’t work');
  expect(token()).toBeUndefined();
});

test('after a link that does not work, the account still leads to the open invitations', async () => {
  const one = invite();
  server.rememberUser();
  follow('replaced');
  await title('This link doesn’t work');
  await link('Workspaces and invitations');
  await title('Your workspaces');
  await screen.findByRole('button', { name: 'Accept the invitation to Harbor' });
  expect(one.status).toBe('PENDING');
});

test.each([
  ['REVOKED', 'Invitation revoked'],
  ['EXPIRED', 'Invitation expired'],
] as const)('an invitation that is %s while the page is open', async (status, text) => {
  const one = invite();
  server.rememberUser();
  follow(one.token);
  const button = await screen.findByRole('button', { name: 'Accept' });
  one.status = status;
  fireEvent.click(button);
  await title(text);
  expect(token()).toBeUndefined();
});

test('an invitation that is sent again while the page is open needs the new link', async () => {
  const one = invite();
  server.rememberUser();
  follow(one.token);
  const button = await screen.findByRole('button', { name: 'Accept' });
  one.token = 'newer';
  fireEvent.click(button);
  await title('This link doesn’t work');
  expect(harbor.roles.has('alex')).toBe(false);
});

test('a full workspace keeps the invitation', async () => {
  const one = invite();
  server.rememberUser();
  follow(one.token);
  server.plan(accept(one), () => apiError(409, 'MEMBER_LIMIT_REACHED'));
  await click('Accept');
  await screen.findByText(/full at the moment. Your invitation stays valid/);
  await click('Accept');
  await title('Harbor');
});

test('the wrong account can switch, and finds the invitation without the link', async () => {
  const one = server.team.invite(harbor, 'robin@example.com');
  server.rememberUser();
  const { address } = follow(one.token);
  await screen.findByRole('heading', { name: 'This is for another account' });
  screen.getByText('alex@example.com');
  expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  await click('Sign out and switch');
  await title('Sign in to Nodewatch');
  expect(token()).toBeUndefined();
  expect(address()).toBe('/login?returnTo=%2Finvite');
  await signIn('robin@example.com');
  await title('Your invitations');
  await click('Accept the invitation to Harbor');
  await title('Harbor');
  expect(server.last(accept(one)).body).toEqual({});
  expect(server.count(accept(one))).toBe(1);
});

test('another account in another tab takes the link away', async () => {
  const one = invite();
  server.rememberUser();
  follow(one.token);
  await screen.findByRole('button', { name: 'Accept' });
  act(() => otherTab.start());
  await waitFor(() => expect(otherTab.getState().status).toBe('authenticated'));
  await act(() => otherTab.signOut());
  await title('Open the link in your email');
  expect(token()).toBeUndefined();
  expect(document.body.textContent).not.toMatch(/Harbor|alex@/);
});

test('without the link, for example after a reload, there is a way on', async () => {
  invite();
  open('/invite');
  await title('Open the link in your email');
  expect(server.count(PREVIEW)).toBe(0);
  await link('Sign in');
  await signIn();
  await title('Your invitations');
  await screen.findByRole('button', { name: 'Accept the invitation to Harbor' });
});

test('a preview that fails can be repeated', async () => {
  const one = invite();
  server.plan(PREVIEW, refuse);
  follow(one.token);
  await screen.findByText('The invitation could not be loaded');
  await click('Try again');
  await title('Join Harbor');
});

// Without the link

test('the start page shows invitations above the form', async () => {
  invite({ role: 'VIEWER' });
  server.rememberUser();
  const { address } = open('/app');
  await screen.findByRole('heading', { name: 'You have an invitation' });
  const text = screen.getByRole('main').textContent ?? '';
  expect(text.indexOf('Harbor')).toBeLessThan(text.indexOf('Workspace name'));
  await click('Accept the invitation to Harbor');
  await title('Harbor');
  await waitFor(() => expect(address()).toBe(`/w/${harbor.id}`));
  await screen.findByText('You joined Harbor');
});

test('members of a workspace find invitations in the switcher', async () => {
  server.addWorkspace('Atlas', 'OWNER');
  invite();
  invite({ workspaceId: server.addWorkspace('Lagoon', 'OWNER', 'ann').id });
  server.rememberUser();
  open('/app');
  await title('Atlas');
  expect(server.count(RECEIVED)).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: /switch workspace/ }));
  await link('2 invitations');
  await title('Your workspaces');
  await click('Decline the invitation to Lagoon');
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Decline invitation',
    }),
  );
  await screen.findByText('You declined the invitation to Lagoon');
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /invitation to Lagoon/ })).toBeNull(),
  );
  await click('Accept the invitation to Harbor');
  await title('Harbor');
  screen.getByRole('button', { name: /^Harbor ?Member/ });
});

test('an admin invitation needs a fresh confirmation, and then continues by itself', async () => {
  const one = invite({ role: 'ADMIN', confirmationRequired: true });
  server.rememberUser();
  open('/app');
  await screen.findByText(/Admins can change a lot/);
  expect(screen.queryByRole('button', { name: /^Accept/ })).toBeNull();
  screen.getByRole('button', { name: 'Decline the invitation to Harbor' });
  await click('Send confirmation email');
  await screen.findByText(/Open the link in the email to alex@example.com/);
  expect(server.count('POST /auth/confirm-email')).toBe(1);
  one.confirmationRequired = false;
  act(() => void window.dispatchEvent(new Event('focus')));
  await click('Accept the invitation to Harbor');
  await title('Harbor');
});

test('an old confirmation says nothing about invitations', async () => {
  server.team.isConfirmationOld = true;
  server.rememberUser();
  open('/app');
  await screen.findByRole('heading', { name: 'Looking for an invitation?' });
  // The form for a workspace is not blocked by it.
  screen.getByLabelText('Workspace name');
  server.team.isConfirmationOld = false;
  invite();
  comeBack();
  await screen.findByRole('button', { name: 'Accept the invitation to Harbor' });
});

test('an unverified account sees neither a request nor a list', async () => {
  server.users.get('alex@example.com')!.emailVerifiedAt = null;
  invite();
  server.rememberUser();
  open('/app');
  await screen.findByRole('heading', { name: 'Verify your email address first' });
  expect(server.count(RECEIVED)).toBe(0);
});

test('accepting while the user signs out elsewhere leaves nothing behind', async () => {
  const one = invite();
  server.rememberUser();
  open('/app');
  const button = await screen.findByRole('button', { name: 'Accept the invitation to Harbor' });
  let answer!: () => void;
  server.plan(
    accept(one),
    () =>
      new Promise((resolve) => {
        answer = () =>
          resolve(
            new Response(
              JSON.stringify({
                id: harbor.id,
                name: 'Harbor',
                role: 'MEMBER',
                permissions: ['workspace:view'],
                createdAt: '2026-01-01T12:00:00.000Z',
                updatedAt: '2026-01-01T12:00:00.000Z',
              }),
              { headers: { 'Content-Type': 'application/json' } },
            ),
          );
      }),
  );
  fireEvent.click(button);
  await waitFor(() => expect(server.count(accept(one))).toBe(1));
  act(() => otherTab.start());
  await waitFor(() => expect(otherTab.getState().status).toBe('authenticated'));
  await act(() => otherTab.signOut());
  await title('Sign in to Nodewatch');
  await act(async () => Promise.resolve(answer()));
  expect(localStorage.getItem('nodewatch-last-workspace')).toBeNull();
  expect(document.body.textContent).not.toContain('Harbor');
});
