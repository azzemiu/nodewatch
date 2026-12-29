import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { forgetLinkToken, readLinkToken, takeLinkToken } from '@/lib/link-token';
import { apiError, FakeAuthServer } from '@/test/fake-auth-server';
import { removeLocks, setVisibility, stubChannels, stubLocks } from '@/test/fake-browser';
import { keptResult } from '@/test/kept-result';
import { json, refuse } from '@/test/mock-api';
import { App } from './app';
import { routes } from './router/routes';

// The real pages and routes with a fake API.

const VERIFY = 'POST /auth/verify-email';
const RESEND = 'POST /auth/resend-verification';
const PROFILE = 'GET /auth/me';
const TOKEN = 'invented-token-of-alex';

let server: FakeAuthServer;
let messages: unknown[];

// Compiling the pages can take longer than a query waits, when the computer is busy.
beforeAll(() =>
  Promise.all([
    import('@/pages/verify-email-page'),
    import('@/pages/register-page'),
    import('@/pages/login-page'),
    import('@/pages/app-entry-page'),
    import('@/pages/start-page'),
    import('@/layouts/account-layout'),
    import('@/pages/account/profile-page'),
    import('@/layouts/auth-layout'),
    import('@/layouts/app/app-layout'),
  ]),
);
beforeEach(() => {
  stubLocks();
  messages = stubChannels();
  server = new FakeAuthServer();
  server.linkOwners.set(TOKEN, 'alex');
});
afterEach(() => {
  vi.useRealTimers();
  forgetLinkToken();
  window.history.replaceState(null, '', '/');
  removeLocks();
  expect(server.reusedTokens).toBe(0);
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  return { ...view, router };
}

/** Like `main.tsx`: the token leaves the address before the router starts. */
function openLink(search = `?token=${TOKEN}`) {
  window.history.replaceState(null, '', `/verify-email${search}`);
  takeLinkToken();
  return open(window.location.pathname + window.location.search);
}

const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const readyTitle = () => title('Verify your email address');
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const verify = () => click('Verify email address');
const shown = (text: string | RegExp) =>
  waitFor(() => {
    const isShown = screen
      .queryAllByText(text)
      .some((each) => each.closest('[data-open]')?.getAttribute('data-open') !== 'false');
    expect(isShown).toBe(true);
  });
/** Lets the countdown go on. It starts a moment after the page shows it. */
async function pass(ms: number) {
  while (vi.getTimerCount() === 0) await new Promise((resolve) => setTimeout(resolve));
  act(() => void vi.advanceTimersByTime(ms));
}
const ACCEPTED = /If this address needs to be verified/;

// The link

test('opening the link uses nothing up, and the button does it once', async () => {
  openLink();
  await readyTitle();
  expect(document.title).toBe('Verify your email address · Nodewatch');
  expect(server.count(VERIFY)).toBe(0);
  verify();
  click('Verifying…');
  fireEvent.submit(screen.getByRole('form', { name: 'Verify your email address' }));
  await title('Email verified');
  expect(server.count(VERIFY)).toBe(1);
  expect(server.last(VERIFY).body).toEqual({ token: TOKEN });
  expect(server.users.get('alex@example.com')?.emailVerifiedAt).not.toBeNull();
  // Screen readers continue with the result.
  expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Email verified' }));
  expect(document.title).toBe('Email verified · Nodewatch');
});

test('without a session, the way leads to signing in, and nobody is signed in', async () => {
  const { router } = openLink();
  await readyTitle();
  verify();
  await title('Email verified');
  expect(server.count('POST /auth/login')).toBe(0);
  expect(server.cookie).toBeUndefined();
  fireEvent.click(screen.getByRole('link', { name: 'Continue to sign in' }));
  await title('Sign in to Nodewatch');
  expect(router.state.location.pathname).toBe('/login');
});

test('the token is in no address, storage, message or text', async () => {
  const log = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
    vi.spyOn(console, level),
  );
  const length = window.history.length;
  server.rememberUser();
  const { router } = openLink();
  await readyTitle();
  const check = () => {
    const kept = JSON.stringify([
      window.location.href,
      window.history.state,
      router.state.location,
      { ...localStorage },
      { ...sessionStorage },
      messages,
      log.map(({ mock }) => mock.calls.map(String)),
    ]);
    expect(kept).not.toContain(TOKEN);
    expect(document.documentElement.outerHTML).not.toContain(TOKEN);
  };
  expect(window.location.pathname + window.location.search).toBe('/verify-email');
  expect(window.history.length).toBe(length);
  check();
  expect(readLinkToken('/verify-email')).toBe(TOKEN);
  verify();
  await title('Email verified');
  check();
  expect(readLinkToken('/verify-email')).toBeUndefined();
  // Only in the body of the one request that needs it.
  const others = server.requests.filter(({ name }) => name !== VERIFY);
  expect(JSON.stringify(others)).not.toContain(TOKEN);
});

test('only the pages of links lose their parameters', () => {
  window.history.replaceState(null, '', `/login?token=${TOKEN}`);
  takeLinkToken();
  expect(window.location.search).toBe(`?token=${TOKEN}`);
  expect(readLinkToken('/login')).toBeUndefined();
  window.history.replaceState(null, '', `/verify-email/?token=${TOKEN}&utm=x#y`);
  takeLinkToken();
  expect(window.location.href).toMatch(/\/verify-email$/);
  expect(readLinkToken('/login')).toBeUndefined();
  expect(readLinkToken('/verify-email')).toBe(TOKEN);
});

test('leaving the page and coming back keeps the link usable', async () => {
  const { router } = openLink();
  await readyTitle();
  await act(() => router.navigate('/login'));
  await title('Sign in to Nodewatch');
  await act(() => router.navigate(-1));
  await readyTitle();
  verify();
  await title('Email verified');
});

test.each(['', '?token=', '?other=1'])(
  'without a token (%s), a new link can be requested',
  async (search) => {
    openLink(search);
    await title('Open the link in your email');
    expect(screen.queryByRole('button', { name: 'Verify email address' })).toBeNull();
    button('Request a new link');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
    expect(server.count(VERIFY)).toBe(0);
  },
);

test('unknown, used and expired links get the same page', async () => {
  const pages: string[] = [];
  for (const token of ['unknown', TOKEN]) {
    // The API gives the same answer for all of them.
    server.linkOwners.clear();
    const { unmount } = openLink(`?token=${token}`);
    await readyTitle();
    verify();
    await title('This link doesn’t work');
    pages.push(screen.getByRole('main').innerHTML);
    unmount();
  }
  expect(pages[0]).toBe(pages[1]);
  expect(pages[0]).toContain('It has expired, was replaced by a newer one, or was used before.');
  expect(readLinkToken('/verify-email')).toBeUndefined();
});

test('a token that the API does not even read counts as invalid', async () => {
  server.plan(VERIFY, () => apiError(400, 'VALIDATION_ERROR'));
  openLink(`?token=${'x'.repeat(200)}`);
  await readyTitle();
  verify();
  await title('This link doesn’t work');
});

// Problems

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
  [
    'an unexpected error',
    () => apiError(500, 'INTERNAL_SERVER_ERROR'),
    'Something went wrong. Try again later.',
  ],
])('after %s, the link stays and works again', async (_name, answer, text) => {
  server.plan(VERIFY, answer);
  openLink();
  await readyTitle();
  verify();
  await shown(text);
  // Nothing is repeated without the user.
  expect(server.count(VERIFY)).toBe(1);
  verify();
  await title('Email verified');
  expect(server.count(VERIFY)).toBe(2);
});

test('when only the answer is lost, another attempt says what may have happened', async () => {
  server.rememberUser();
  server.processAndLose(VERIFY);
  openLink();
  await readyTitle();
  verify();
  await shown(/could not be reached/);
  verify();
  await title('This link doesn’t work');
  screen.getByText('Used it before? Then you’re verified.');
  fireEvent.click(screen.getByRole('link', { name: 'Open Nodewatch' }));
  await title('Welcome, alex');
  await screen.findByLabelText('Workspace name');
});

test('after too many attempts, the button waits as long as the API says', async () => {
  server.plan(VERIFY, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '120' }));
  openLink();
  await readyTitle();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  verify();
  await shown('Too many attempts. Try again in 2 minutes.');
  expect(button('Verify email address').getAttribute('aria-disabled')).toBe('true');
  verify();
  expect(server.count(VERIFY)).toBe(1);
  await pass(121_000);
  expect(button('Verify email address').getAttribute('aria-disabled')).toBeNull();
  verify();
  await title('Email verified');
});

test('after a reload, the page still says that the address is verified', async () => {
  const { router, unmount } = openLink();
  await readyTitle();
  verify();
  await title('Email verified');
  const state = await keptResult(router);
  unmount();
  render(
    <App
      router={createMemoryRouter(routes, {
        initialEntries: [{ pathname: '/verify-email', state }],
      })}
      session={new AuthSession(api)}
    />,
  );
  await title('Email verified');
  expect(server.count(VERIFY)).toBe(1);
});

// With a session

test('a signed-in user continues to a profile that is up to date', async () => {
  server.rememberUser();
  openLink();
  await readyTitle();
  await waitFor(() => expect(server.count(PROFILE)).toBe(1));
  verify();
  await title('Email verified');
  await screen.findByText('You are signed in as alex@example.com.');
  expect(server.count(PROFILE)).toBe(2);
  fireEvent.click(screen.getByRole('link', { name: 'Continue to Nodewatch' }));
  await title('Welcome, alex');
  screen.getByLabelText('Workspace name');
  expect(screen.queryByRole('button', { name: /Resend/ })).toBeNull();
});

test('a link of another account changes neither the session nor its profile', async () => {
  const session = server.rememberUser('robin');
  openLink();
  await readyTitle();
  verify();
  await title('Email verified');
  await screen.findByText(
    'You are signed in as robin@example.com. This address is not verified yet.',
  );
  expect(document.body.textContent).not.toContain('alex');
  expect(session.isActive).toBe(true);
  fireEvent.click(screen.getByRole('link', { name: 'Continue to Nodewatch' }));
  await title('Welcome, robin');
  screen.getByRole('heading', { name: 'Verify your email address first' });
});

test.each([
  [
    'the tab is visible again',
    () => {
      setVisibility('hidden');
      setVisibility('visible');
      // Browsers report both.
      window.dispatchEvent(new Event('focus'));
    },
  ],
  ['its window is used again', () => window.dispatchEvent(new Event('focus'))],
])('a tab that was open notices the verification when %s', async (_name, comeBack) => {
  server.rememberUser();
  open('/app/account');
  await title('Your account');
  await screen.findByText('Not verified');
  server.users.get('alex@example.com')!.emailVerifiedAt = '2026-01-01T12:00:00.000Z';
  const before = server.count(PROFILE);
  act(comeBack);
  const status = await screen.findByText('Verified');
  expect(status.closest('[role=status]')).not.toBeNull();
  expect(screen.queryByRole('button', { name: /Resend/ })).toBeNull();
  expect(server.count(PROFILE)).toBe(before + 1);
});

test('the account page requests an email for the own address only', async () => {
  server.rememberUser();
  open('/app/account');
  await title('Your account');
  await screen.findByText('Not verified');
  expect(screen.queryByRole('textbox')).toBeNull();
  click('Resend verification email');
  await shown(ACCEPTED);
  expect(server.last(RESEND).body).toEqual({ email: 'alex@example.com' });
  expect(button('Resend verification email').getAttribute('aria-disabled')).toBe('true');
  click('Resend verification email');
  expect(server.count(RESEND)).toBe(1);
  screen.getByText('Not verified');
});

// A new email

async function openRequest() {
  openLink('');
  await title('Open the link in your email');
}
const field = () => screen.getByLabelText<HTMLInputElement>('Email address');
const enter = (value: string) => fireEvent.change(field(), { target: { value } });
const request = () => click('Request a new link');

test('the answer is the same for unknown, verified and unverified addresses', async () => {
  server.users.get('robin@example.com')!.emailVerifiedAt = '2026-01-01T12:00:00.000Z';
  const pages: string[] = [];
  for (const email of ['alex@example.com', 'robin@example.com', 'nobody@example.com']) {
    openLink('');
    const main = await screen.findByRole('main');
    await title('Open the link in your email');
    enter(` ${email} `);
    request();
    await shown(ACCEPTED);
    expect(server.last(RESEND).body).toEqual({ email });
    pages.push(main.innerHTML.replaceAll(/in \d+ s/g, 'in N s'));
    document.body.replaceChildren();
  }
  expect(new Set(pages).size).toBe(1);
  expect(pages[0]).not.toMatch(/was sent|we sent|has been sent|no account/i);
});

test('the address is checked first', async () => {
  await openRequest();
  request();
  await shown('Enter your email address.');
  expect(document.activeElement).toBe(field());
  enter('sam@example');
  request();
  await shown('Use the form name@example.com.');
  expect(field().getAttribute('aria-invalid')).toBe('true');
  expect(server.count(RESEND)).toBe(0);
  enter('sam@example.com');
  expect(field().getAttribute('aria-invalid')).toBe('false');
});

test('while a request runs, no second one is sent', async () => {
  await openRequest();
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  server.plan(RESEND, async () => {
    await waiting;
    return json({ message: 'Done' }, 202);
  });
  enter('sam@example.com');
  request();
  fireEvent.click(await screen.findByRole('button', { name: 'Sending…' }));
  fireEvent.submit(screen.getByRole('form', { name: 'Request a new link' }));
  expect(field().readOnly).toBe(true);
  expect(server.count(RESEND)).toBe(1);
  answer();
  await shown(ACCEPTED);
});

test('the pause counts for one address and is not read out every second', async () => {
  await openRequest();
  enter('sam@example.com');
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  request();
  await shown(ACCEPTED);
  const wait = screen.getByText(/in 60 s/);
  // The name of the button stays the same, and no live region contains the time.
  expect(wait.getAttribute('aria-hidden')).toBe('true');
  expect(wait.closest('[role=status], [role=alert], [aria-live]')).toBeNull();
  button('Request a new link');
  await pass(20_000);
  screen.getByText(/in 40 s/);

  // A corrected address can be sent at once.
  enter('sam@example.org');
  expect(button('Request a new link').getAttribute('aria-disabled')).toBeNull();
  enter('SAM@example.com');
  expect(button('Request a new link').getAttribute('aria-disabled')).toBe('true');
  await pass(41_000);
  request();
  await waitFor(() => expect(server.count(RESEND)).toBe(2));
});

test('after a failure, the address stays and can be sent again', async () => {
  await openRequest();
  server.plan(RESEND, refuse);
  enter('sam@example.com');
  request();
  await shown(/The server could not be reached/);
  expect(field().value).toBe('sam@example.com');
  request();
  await shown(ACCEPTED);
  expect(server.count(RESEND)).toBe(2);
});

test('after too many requests, no address can be sent before the API allows it', async () => {
  await openRequest();
  server.plan(RESEND, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '600' }));
  enter('sam@example.com');
  request();
  await shown('Too many attempts. Try again in 10 minutes.');
  enter('other@example.com');
  await shown('Too many attempts. Try again in 10 minutes.');
  request();
  expect(server.count(RESEND)).toBe(1);
});

// After the registration

async function register() {
  const view = open('/register');
  await title('Create your account');
  const entries = {
    'First name': 'Zoë',
    'Last name': 'Nowak',
    'Email address': 'zoe@example.com',
    Password: 'fünfzehn Zwerge',
    'Confirm password': 'fünfzehn Zwerge',
  };
  for (const [label, value] of Object.entries(entries)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  fireEvent.submit(screen.getByRole('form', { name: 'Create your account' }));
  await title('Check your email');
  return view;
}

test('the registration may have sent an email, so the next one has to wait', async () => {
  await register();
  const name = 'Resend verification email';
  expect(button(name).getAttribute('aria-disabled')).toBe('true');
  click(name);
  expect(server.count(RESEND)).toBe(0);
  await pass(61_000);
  click(name);
  await shown(ACCEPTED);
  expect(server.last(RESEND).body).toEqual({ email: 'zoe@example.com' });
  expect(screen.queryByRole('textbox')).toBeNull();
});

test('after a reload, the form asks for the address and keeps the pause', async () => {
  const { router, unmount } = await register();
  const { state } = router.state.location as { state: unknown };
  expect(JSON.stringify(state)).not.toMatch(/zoe/i);
  unmount();
  const reloaded = createMemoryRouter(routes, {
    initialEntries: [{ pathname: '/register', state }],
  });
  render(<App router={reloaded} session={new AuthSession(api)} />);
  await title('Check your email');
  enter('zoe@example.com');
  const form = within(screen.getByRole('form', { name: 'Resend verification email' }));
  expect(form.getByRole('button').getAttribute('aria-disabled')).toBe('true');
  await pass(61_000);
  fireEvent.click(form.getByRole('button'));
  await shown(ACCEPTED);
  expect(server.last(RESEND).body).toEqual({ email: 'zoe@example.com' });
});
