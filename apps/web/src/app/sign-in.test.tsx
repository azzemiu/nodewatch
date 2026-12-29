import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { apiError, FakeAuthServer, PASSWORD } from '@/test/fake-auth-server';
import { removeLocks, stubChannels, stubLocks } from '@/test/fake-browser';
import { refuse } from '@/test/mock-api';
import { App } from './app';
import { routes } from './router/routes';

// The real pages and routes with a fake API.

const EMAIL = 'alex@example.com';
const LOGIN = 'POST /auth/login';
const REFRESH = 'POST /auth/refresh';
const LOGOUT = 'POST /auth/logout';

let server: FakeAuthServer;
let otherTab: AuthSession;

// Compiling the pages can take longer than a query waits, when the computer is busy.
beforeAll(() =>
  Promise.all([
    import('@/pages/landing-page'),
    import('@/pages/login-page'),
    import('@/pages/app-entry-page'),
    import('@/pages/start-page'),
    import('@/layouts/account-layout'),
    import('@/pages/account/profile-page'),
    import('@/layouts/auth-layout'),
    import('@/layouts/app/app-layout'),
    import('@/layouts/start-menu'),
  ]),
);
beforeEach(() => {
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

function open(...entries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries });
  const headings = new Set<string>();
  // Everything that was visible at any moment, to find pages that flash.
  const observer = new MutationObserver(() => {
    for (const { textContent } of document.querySelectorAll('h1')) headings.add(textContent);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  const address = () => {
    const { pathname, search, hash } = router.state.location;
    return pathname + search + hash;
  };
  return { router, address, headings };
}

const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const signInTitle = () => title('Sign in to Nodewatch');
const email = () => screen.getByLabelText<HTMLInputElement>('Email address');
const password = () => screen.getByLabelText<HTMLInputElement>('Password');
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const accountTitle = () => title('Your account');

function signIn(secret = PASSWORD, address = EMAIL) {
  fireEvent.change(email(), { target: { value: address } });
  fireEvent.change(password(), { target: { value: secret } });
  fireEvent.submit(screen.getByRole('form', { name: 'Sign in' }));
}

/** The message below the fields, once it is there. */
const problem = (text: string | RegExp) =>
  waitFor(() => {
    const shown = within(screen.getByRole('alert')).getByText(text);
    expect(shown.closest('[data-open]')?.getAttribute('data-open')).toBe('true');
  });

// Signing in

test('the page starts empty and offers only what works', async () => {
  open('/login');
  await signInTitle();
  expect(document.title).toBe('Sign in · Nodewatch');
  expect([email().value, password().value]).toEqual(['', '']);
  const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  expect(links).toEqual(['/', '/forgot-password', '/register', '/status']);
  expect(document.body.textContent).not.toMatch(/preview/i);
});

test('signing in leads into the application, and the credentials stay nowhere', async () => {
  const { address, router } = open('/login');
  await signInTitle();
  signIn();
  await title('Welcome, alex');
  expect(address()).toBe('/app/start');
  expect(server.last(LOGIN).body).toEqual({ email: EMAIL, password: PASSWORD });
  expect(document.title).toBe('Get started · Nodewatch');
  // Screen readers and the keyboard continue on the new page.
  expect(document.activeElement).toBe(screen.getByRole('main'));

  expect(document.body.textContent).not.toMatch(/session-|header\./);
  const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, router.state]);
  expect(stored).not.toMatch(/Ünicode|header\.|alex@/);
});

test('the account page shows the profile', async () => {
  server.rememberUser();
  open('/app/account');
  await accountTitle();
  await screen.findByText(EMAIL);
  screen.getByText('Not verified');
  expect(document.title).toBe('Your account · Nodewatch');
});

test('a verified address is shown as verified', async () => {
  server.verifyAll();
  server.rememberUser();
  open('/app/account');
  await screen.findByText('Verified');
  expect(screen.queryByRole('button', { name: 'Resend verification email' })).toBeNull();
});

test('wrong credentials keep the page, and another attempt works', async () => {
  const { address } = open('/login');
  await signInTitle();
  signIn('wrong');
  await problem('The email address or password is incorrect.');
  expect(address()).toBe('/login');
  expect(document.activeElement).toBe(password());
  expect(email().value).toBe(EMAIL);
  // The same answer for an address without an account.
  signIn(PASSWORD, 'nobody@example.com');
  await waitFor(() => expect(server.count(LOGIN)).toBe(2));
  await problem('The email address or password is incorrect.');
  signIn();
  await title('Welcome, alex');
});

test('incomplete entries are not sent', async () => {
  open('/login');
  await signInTitle();
  signIn('', '');
  signIn(PASSWORD, 'alex@');
  expect(server.count(LOGIN)).toBe(0);
});

const internal = () => apiError(500, 'INTERNAL_SERVER_ERROR');
const htmlFromProxy = () => new Response('<h1>nginx: upstream 10.0.0.7</h1>', { status: 502 });
test.each([
  [
    'no connection',
    refuse,
    'The server could not be reached. Check your connection and try again.',
  ],
  [
    'no database',
    () => apiError(503, 'DATABASE_UNAVAILABLE'),
    'The service is temporarily unavailable. Try again in a moment.',
  ],
  ['an unexpected error', internal, 'Something went wrong. Try again later.'],
  [
    'an answer of a proxy',
    htmlFromProxy,
    'The service is temporarily unavailable. Try again in a moment.',
  ],
])('%s has its own message and can be repeated', async (_name, answer, text) => {
  open('/login');
  await signInTitle();
  server.plan(LOGIN, answer);
  signIn();
  await problem(text);
  expect(document.body.textContent).not.toMatch(/nginx|INTERNAL|DATABASE/);
  signIn();
  await title('Welcome, alex');
});

test('after too many attempts, the form waits', async () => {
  open('/login');
  await signInTitle();
  server.plan(LOGIN, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '120' }));
  signIn();
  await problem('Too many attempts. Try again in 2 minutes.');
  signIn();
  expect(server.count(LOGIN)).toBe(1);
});

test('a slow answer is sent for once and can arrive after the page was left', async () => {
  const { router } = open('/login');
  await signInTitle();
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  server.plan(LOGIN, async () => {
    await waiting;
    return apiError(500, 'INTERNAL_SERVER_ERROR');
  });
  signIn();
  signIn();
  await screen.findByRole('button', { name: 'Signing in…' });
  signIn();
  expect(server.count(LOGIN)).toBe(1);
  await act(() => router.navigate('/status'));
  answer();
  await title('System Status');
  expect(router.state.location.pathname).toBe('/status');
});

// Access

test('without a session, the application leads to the form and back', async () => {
  const { address, headings } = open('/app/account?view=1#appearance');
  await signInTitle();
  expect(address()).toBe('/login?returnTo=%2Fapp%2Faccount%3Fview%3D1%23appearance');
  expect([...headings]).toEqual(['Sign in to Nodewatch']);
  expect(server.count('GET /auth/me')).toBe(0);
  signIn();
  await accountTitle();
  expect(address()).toBe('/app/account?view=1#appearance');
});

test.each(['https://evil.example/app', '//evil.example', '/\\evil.example', 'javascript:alert(1)'])(
  'signing in never leads to %s',
  async (target) => {
    const { address } = open(`/login?returnTo=${encodeURIComponent(target)}`);
    await signInTitle();
    signIn();
    await title('Welcome, alex');
    expect(address()).toBe('/app/start');
  },
);

test('reloading keeps the user signed in, without showing the form', async () => {
  server.rememberUser();
  const { address, headings } = open('/app');
  await title('Welcome, alex');
  expect(address()).toBe('/app/start');
  expect([...headings]).not.toContain('Sign in to Nodewatch');
  expect(server.count(REFRESH)).toBe(1);
});

test.each(['/login', '/login?returnTo=%2Flogin'])(
  'signed-in users who open %s never see the form',
  async (path) => {
    server.rememberUser();
    const { address, headings } = open(path);
    await title('Welcome, alex');
    expect(address()).toBe('/app/start');
    expect([...headings]).not.toContain('Sign in to Nodewatch');
  },
);

test('without an answer, the application says so and does not ask for the password', async () => {
  server.rememberUser();
  server.plan(REFRESH, refuse);
  const { address } = open('/app');
  await title('Your account is temporarily unavailable');
  expect(address()).toBe('/app');
  click('Try again');
  await title('Welcome, alex');
});

test('the form can be used when the session could not be checked', async () => {
  server.plan(REFRESH, refuse);
  open('/login');
  await signInTitle();
  signIn();
  await title('Welcome, alex');
});

test('a session that ended elsewhere leads to the form with the reason', async () => {
  const session = server.rememberUser();
  const { address } = open('/app/account');
  await accountTitle();
  session.isActive = false;
  fireEvent(window, new Event('visibilitychange'));
  await signInTitle();
  screen.getByText('Your session has ended. Sign in again.');
  expect(address()).toBe('/login?returnTo=%2Fapp%2Faccount');
});

test('a page that the browser brings back is checked again', async () => {
  const session = server.rememberUser();
  open('/app/account');
  await accountTitle();
  session.isActive = false;
  fireEvent(window, Object.assign(new Event('pageshow'), { persisted: true }));
  await signInTitle();
  expect(document.body.textContent).not.toContain(EMAIL);
});

// The profile

test('a profile that could not be loaded can be repeated, and signing out still works', async () => {
  server.rememberUser();
  server.plan('GET /auth/me', internal, internal);
  open('/app/account');
  await screen.findByText('Your profile could not be loaded');
  screen.getByRole('button', { name: 'Sign out' });
  click('Try again');
  await waitFor(() => expect(server.count('GET /auth/me')).toBe(2));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Try again' }).ariaBusy).not.toBe('true'),
  );
  click('Try again');
  await screen.findByText(EMAIL);
});

// Signing out

test('signing out ends the session and removes everything of the user', async () => {
  const session = server.rememberUser();
  const { address, router } = open('/status', '/app/account');
  await accountTitle();
  click('Sign out');
  await signInTitle();
  screen.getByText('You have signed out.');
  expect(session.isActive).toBe(false);
  expect(server.cookie).toBeUndefined();
  // The next person does not start where the last one stopped.
  expect(address()).toBe('/login');
  expect(document.body.textContent).not.toMatch(/alex/i);

  // Neither the history nor the address leads back in.
  await act(() => router.navigate(-1));
  await title('System Status');
  await act(() => router.navigate('/app'));
  await signInTitle();
  expect(server.count('GET /auth/me')).toBe(1);
});

test('when signing out fails, the page says that the user is still signed in', async () => {
  const session = server.rememberUser();
  const { address } = open('/app/account');
  await accountTitle();
  server.plan(LOGOUT, refuse);
  click('Sign out');
  const message = await screen.findByText('Signing out was not confirmed');
  const alert = message.closest('[role=alert]');
  expect(alert?.textContent).toContain('treat this browser as signed in');
  expect(address()).toBe('/app/account');
  expect(session.isActive).toBe(true);
  click('Sign out');
  await signInTitle();
  expect(session.isActive).toBe(false);
});

test('other tabs sign in, change the user and sign out together', async () => {
  open('/login');
  await signInTitle();
  await act(() => otherTab.signIn({ email: EMAIL, password: PASSWORD }));
  await title('Welcome, alex');
  await act(() => otherTab.signIn({ email: 'robin@example.com', password: PASSWORD }));
  await title('Welcome, robin');
  expect(document.body.textContent).not.toMatch(/alex/i);
  await act(() => otherTab.signOut());
  await signInTitle();
  expect(document.body.textContent).not.toMatch(/robin/i);
});

// The start page

test('the start page leads to the form and never asks for a session', async () => {
  server.rememberUser();
  const { address } = open('/');
  const link = await screen.findByRole('link', { name: 'Sign in' });
  click('Menu');
  // Not by role, because reading the whole page again and again can take longer than the wait.
  await waitFor(() => expect(document.querySelector('[role=dialog]')).not.toBeNull());
  const menu = screen.getByRole('dialog', { name: 'Menu' });
  expect(within(menu).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
  expect(server.requests).toEqual([]);
  fireEvent.click(link);
  // The browser remembers the user, which only the form finds out.
  await title('Welcome, alex');
  expect(address()).toBe('/app/start');
});

test('the start page offers the application to users it already knows', async () => {
  server.rememberUser();
  const { router } = open('/app');
  await title('Welcome, alex');
  await act(() => router.navigate('/'));
  const link = await screen.findByRole('link', { name: 'Open app' });
  expect(link.getAttribute('href')).toBe('/app');
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
});
