import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useEffect } from 'react';
import { type RouteObject, createMemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { App } from '@/app/app';
import { routes } from '@/app/router/routes';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { useAuth, useAuthSession, useCurrentUser, useIsEmailVerified } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { FakeAuthServer, PASSWORD, apiError } from '@/test/fake-auth-server';
import { removeLocks, stubChannels, stubLocks } from '@/test/fake-browser';
import { refuse } from '@/test/mock-api';
import { GuestOnly, RequireSession, RequireVerifiedEmail } from './guards';
import {
  useChangePassword,
  useForgotPassword,
  useRegister,
  useResendVerification,
  useResetPassword,
  useRevokeSession,
  useSessions,
  useSignIn,
  useSignOut,
  useSignOutEverywhere,
  useVerifyEmail,
} from './use-account-actions';

// These tests use a fake API. The pages exist only here.

const ALEX = { email: 'alex@example.com', password: PASSWORD };
const ROBIN = { email: 'robin@example.com', password: PASSWORD };

let server: FakeAuthServer;
let queryClient: QueryClient;
let otherTab: AuthSession;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-01-01T12:00:00Z') });
  stubLocks();
  stubChannels();
  server = new FakeAuthServer();
  otherTab = new AuthSession(api);
});
afterEach(() => {
  otherTab.stop();
  removeLocks();
  expect(server.reusedTokens).toBe(0);
});

const settle = (ms = 20) => act(() => vi.advanceTimersByTimeAsync(ms));

function Location() {
  const { pathname, search, hash } = useLocation();
  const client = useQueryClient();
  useEffect(() => {
    queryClient = client;
  }, [client]);
  return <p data-testid="location">{pathname + search + hash}</p>;
}

function SignInPage() {
  const signIn = useSignIn();
  return (
    <>
      <Location />
      <h1>Sign in</h1>
      <button onClick={() => void signIn.run(ALEX)}>Sign in as Alex</button>
      <button onClick={() => void signIn.run({ ...ALEX, password: 'wrong' })}>Mistype</button>
      <p role="alert">{describeError(signIn.error)}</p>
    </>
  );
}

function AccountPage() {
  const { api: protectedApi } = useAuthSession();
  const { data: user } = useCurrentUser();
  const isVerified = useIsEmailVerified();
  const sessions = useSessions();
  const revoke = useRevokeSession();
  const signOut = useSignOut();
  // Like a feature that does not think about users at all.
  const items = useQuery({
    queryKey: ['items'],
    queryFn: () => protectedApi.get('/items', { schema: z.object({ owner: z.string() }) }),
  });
  return (
    <>
      <Location />
      <h1>Account</h1>
      <p>{user && `Hello ${user.firstName}, verified: ${isVerified}`}</p>
      <p>{items.data && `Items of ${items.data.owner}`}</p>
      <input aria-label="Draft" />
      <ul>
        {sessions.data?.map(({ id, isCurrent }) => (
          <li key={id}>
            <button onClick={() => void revoke.run(id)}>
              {isCurrent ? 'Revoke this session' : 'Revoke other session'}
            </button>
          </li>
        ))}
      </ul>
      <button onClick={() => void signOut.run()}>Sign out</button>
      <p role="alert">{describeError(signOut.error)}</p>
    </>
  );
}

const Page = ({ title }: { title: string }) => (
  <>
    <Location />
    <h1>{title}</h1>
  </>
);

const testRoutes: RouteObject[] = [
  {
    element: <GuestOnly homePath="/account" pending={<p>Loading</p>} />,
    children: [{ path: '/sign-in', element: <SignInPage /> }],
  },
  {
    element: <RequireSession signInPath="/sign-in" pending={<p>Loading</p>} />,
    children: [
      { path: '/account', element: <AccountPage /> },
      { path: '/verify', element: <Page title="Verify your address" /> },
      {
        element: <RequireVerifiedEmail verifyPath="/verify" />,
        children: [{ path: '/workspaces/new', element: <Page title="New workspace" /> }],
      },
    ],
  },
  ...routes,
];

async function open(path: string) {
  const router = createMemoryRouter(testRoutes, { initialEntries: [path] });
  render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  // Before any answer has arrived.
  const first = document.body.textContent;
  await settle();
  return { router, first };
}

const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const location = () => screen.getByTestId('location').textContent;
async function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
}

/** Runs hooks for actions in a component below the providers. */
async function withHook<T>(useHook: () => T): Promise<{ current: T }> {
  const result = {} as { current: T };
  function Probe() {
    const value = useHook();
    useEffect(() => {
      result.current = value;
    });
    return <Location />;
  }
  const router = createMemoryRouter([{ path: '/', element: <Probe /> }]);
  render(<App router={router} session={new AuthSession(api)} />);
  await settle();
  return result;
}

// Route protection

test('restores the session without showing the sign-in page first', async () => {
  server.rememberUser();
  const { first } = await open('/account');
  expect(first).toBe('Loading');
  expect(heading()).toBe('Account');
  screen.getByText('Hello alex, verified: false');
  expect(server.count('POST /auth/refresh')).toBe(1);
});

test('returns to the intended page after signing in', async () => {
  await open('/account?tab=sessions#list');
  expect(location()).toBe('/sign-in?returnTo=%2Faccount%3Ftab%3Dsessions%23list');
  await click('Mistype');
  expect(screen.getByRole('alert').textContent).toBe('The email address or password is incorrect.');
  await click('Sign in as Alex');
  expect(location()).toBe('/account?tab=sessions#list');
});

test.each(['https://evil.example', '//evil.example', '/.//evil.example', '/\\evil.example'])(
  'does not lead to %s after signing in',
  async (target) => {
    await open(`/sign-in?returnTo=${encodeURIComponent(target)}`);
    await click('Sign in as Alex');
    expect(location()).toBe('/account');
  },
);

test('signed-in users skip guest pages, without a loop', async () => {
  server.rememberUser();
  const { first } = await open('/sign-in?returnTo=%2Fsign-in');
  expect(first).toBe('Loading');
  expect(location()).toBe('/account');
});

test('after signing out, the page of the last user is not remembered', async () => {
  server.rememberUser();
  await open('/account');
  await click('Sign out');
  expect(location()).toBe('/sign-in');
});

test('offers another attempt when the API cannot restore the session', async () => {
  server.rememberUser();
  server.plan('POST /auth/refresh', refuse);
  await open('/account');
  expect(heading()).toBe('Your account is temporarily unavailable');
  screen.getByText('The server could not be reached. Check your connection and try again.');
  await click('Try again');
  expect(heading()).toBe('Account');
});

test('only some pages need a verified address', async () => {
  server.rememberUser();
  const { router } = await open('/workspaces/new');
  expect(location()).toBe('/verify?returnTo=%2Fworkspaces%2Fnew');
  for (const user of server.users.values()) user.emailVerifiedAt = '2026-01-01T12:00:00.000Z';
  await act(() => router.navigate('/workspaces/new'));
  await settle();
  expect(heading()).toBe('New workspace');
});

test('the public pages do not use authentication', async () => {
  server.plan('POST /auth/refresh', refuse);
  const { router } = await open('/status');
  await settle(1000);
  await vi.waitFor(() => screen.getByText('System operational'));
  await act(() => router.navigate('/'));
  await settle();
  expect(server.requests.map(({ name }) => name)).not.toContain('POST /auth/refresh');
});

// Data of the user

test('signing out removes private data and keeps public data', async () => {
  server.rememberUser();
  await open('/account');
  screen.getByText('Items of alex');
  queryClient.setQueryDefaults(['public'], { meta: { isPublic: true } });
  queryClient.setQueryData(['public'], 1);
  await click('Sign out');
  const keys = queryClient.getQueryCache().getAll();
  expect(keys.map(({ queryKey }) => queryKey)).toEqual([['public']]);
});

test('another user in another tab replaces everything on the page', async () => {
  server.rememberUser();
  await open('/account');
  screen.getByText('Items of alex');
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'by Alex' } });
  await act(() => otherTab.signIn(ROBIN));
  await settle();
  screen.getByText('Hello robin, verified: false');
  screen.getByText('Items of robin');
  expect(document.body.textContent).not.toContain('alex');
  expect(screen.getByLabelText<HTMLInputElement>('Draft').value).toBe('');
  expect(
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map(({ state }) => state),
    ),
  ).not.toMatch(/alex/);
});

test('lists and revokes sessions', async () => {
  server.rememberUser();
  server.rememberUser();
  await open('/account');
  await click('Revoke other session');
  expect(screen.queryByRole('button', { name: 'Revoke other session' })).toBeNull();
  expect(heading()).toBe('Account');
  await click('Revoke this session');
  expect(heading()).toBe('Sign in');
});

test('a failed sign-out is visible and can be repeated', async () => {
  server.rememberUser();
  await open('/account');
  server.plan('POST /auth/logout', () => apiError(503, 'DATABASE_UNAVAILABLE'));
  await click('Sign out');
  expect(screen.getByRole('alert').textContent).toContain('temporarily unavailable');
  await click('Sign out');
  expect(heading()).toBe('Sign in');
});

// Actions

test('registering does not sign in', async () => {
  const hook = await withHook(() => ({ auth: useAuth(), register: useRegister() }));
  const data = { ...ALEX, firstName: 'Alex', lastName: 'Morgan' };
  await act(() => hook.current.register.run(data));
  expect(hook.current.register.data).toEqual({ message: 'Done' });
  expect(server.last('POST /auth/register').body).toEqual(data);
  expect(hook.current.auth.status).toBe('unauthenticated');
});

test('verifying the address updates the profile', async () => {
  server.rememberUser();
  const hook = await withHook(() => ({
    isVerified: useIsEmailVerified(),
    verify: useVerifyEmail(),
    resend: useResendVerification(),
  }));
  expect(hook.current.isVerified).toBe(false);
  await act(() => hook.current.verify.run({ token: 'old' }));
  expect(describeError(hook.current.verify.error)).toContain('invalid or has expired');
  await act(() => hook.current.resend.run({ email: ALEX.email }));
  expect(hook.current.resend.data).toEqual({ message: 'Done' });
  // As in StrictMode, where effects run twice. The token works only once.
  await act(() =>
    Promise.all([
      hook.current.verify.run({ token: 'valid' }),
      hook.current.verify.run({ token: 'valid' }),
    ]),
  );
  await settle();
  expect(server.count('POST /auth/verify-email')).toBe(2);
  expect(hook.current.verify.error).toBeUndefined();
  expect(hook.current.isVerified).toBe(true);
});

test('resetting the password ends a session of the account in this browser', async () => {
  server.rememberUser();
  const hook = await withHook(() => ({
    auth: useAuth(),
    forgot: useForgotPassword(),
    reset: useResetPassword(),
  }));
  await act(() => hook.current.forgot.run({ email: ALEX.email }));
  expect(hook.current.forgot.data).toEqual({ message: 'Done' });
  await act(() => hook.current.reset.run({ token: 'valid', newPassword: ' new ' }));
  expect(server.last('POST /auth/reset-password').body).toMatchObject({ newPassword: ' new ' });
  expect(hook.current.reset.data).toEqual({ message: 'Done' });
  expect(hook.current.auth.status).toBe('unauthenticated');
});

test('no cache keeps passwords, email tokens or access tokens', async () => {
  const hook = await withHook(() => ({
    user: useCurrentUser(),
    signIn: useSignIn(),
    change: useChangePassword(),
    verify: useVerifyEmail(),
    everywhere: useSignOutEverywhere(),
  }));
  await act(() => hook.current.signIn.run(ALEX));
  await act(() => hook.current.verify.run({ token: 'valid' }));
  server.plan('POST /auth/change-password', () => apiError(400, 'INVALID_CURRENT_PASSWORD'));
  act(() =>
    hook.current.change.run(undefined, { currentPassword: PASSWORD, newPassword: PASSWORD }),
  );
  await settle();
  expect(hook.current.user.data?.email).toBe(ALEX.email);
  const caches = [queryClient.getQueryCache(), queryClient.getMutationCache()];
  const content = JSON.stringify(
    caches.map((cache) => cache.getAll().map(({ state, options }) => [state, options])),
  );
  expect(content).not.toMatch(/Ünicode|header\.|"valid"/);
  await act(() => hook.current.everywhere.run());
  expect(hook.current.user.data).toBeUndefined();
});
