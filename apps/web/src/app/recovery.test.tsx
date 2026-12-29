import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { forgetLinkToken, readLinkToken, takeLinkToken } from '@/lib/link-token';
import { apiError, FakeAuthServer, PASSWORD } from '@/test/fake-auth-server';
import { removeLocks, stubChannels, stubLocks } from '@/test/fake-browser';
import { keptResult } from '@/test/kept-result';
import { errorBody, json, refuse } from '@/test/mock-api';
import { App } from './app';
import { routes } from './router/routes';

// The real pages and routes with a fake API.

const FORGOT = 'POST /auth/forgot-password';
const RESET = 'POST /auth/reset-password';
const REFRESH = 'POST /auth/refresh';
const TOKEN = 'invented-token-of-alex';
/** Spaces at the ends belong to it. */
const SECRET = '  neun Zwerge üben  ';

let server: FakeAuthServer;
let messages: unknown[];
const otherTabs: AuthSession[] = [];

// Compiling the pages can take longer than a query waits, when the computer is busy.
beforeAll(() =>
  Promise.all([
    import('@/pages/forgot-password-page'),
    import('@/pages/reset-password-page'),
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
  for (const tab of otherTabs.splice(0)) tab.stop();
  forgetLinkToken();
  window.history.replaceState(null, '', '/');
  removeLocks();
  expect(server.reusedTokens).toBe(0);
});

function open(entry: string | { pathname: string; state: unknown }) {
  const router = createMemoryRouter(routes, { initialEntries: [entry] });
  const view = render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  const address = () => router.state.location.pathname + router.state.location.search;
  return { ...view, router, address };
}

/** Like `main.tsx`: the token leaves the address before the router starts. */
function openLink(search = `?token=${TOKEN}`) {
  window.history.replaceState(null, '', `/reset-password${search}`);
  takeLinkToken();
  return open(window.location.pathname + window.location.search);
}

async function openOtherTab(): Promise<AuthSession> {
  const tab = new AuthSession(api);
  otherTabs.push(tab);
  tab.start();
  await waitFor(() => expect(tab.getState().status).toBe('authenticated'));
  return tab;
}

const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const resetTitle = () => title('Reset your password');
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const enter = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const follow = (name: string) => fireEvent.click(screen.getByRole('link', { name }));
const linkTo = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
const shown = (text: string | RegExp) =>
  waitFor(() => {
    const isShown = screen
      .queryAllByText(text)
      .some((each) => each.closest('[data-open]')?.getAttribute('data-open') !== 'false');
    expect(isShown).toBe(true);
  });
const errorOf = (label: string) => {
  const input = field(label);
  if (input.getAttribute('aria-invalid') !== 'true') return undefined;
  const ids = input.getAttribute('aria-describedby')?.split(' ') ?? [];
  return document.getElementById(ids.find((id) => id.endsWith('-error')) ?? '')?.textContent;
};
/** Lets the countdown go on. It starts a moment after the page shows it. */
async function pass(ms: number) {
  while (vi.getTimerCount() === 0) await new Promise((resolve) => setTimeout(resolve));
  act(() => void vi.advanceTimersByTime(ms));
}
const useFakeClock = () => vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });

function choose(password = SECRET, confirmation = password) {
  enter('New password', password);
  enter('Confirm new password', confirmation);
}
const send = () => fireEvent.submit(screen.getByRole('form', { name: 'Reset your password' }));
function request(email: string) {
  enter('Email address', email);
  fireEvent.submit(screen.getByRole('form', { name: 'Send reset link' }));
}

// Asking for a link

test('signing in leads to the request and back, and keeps the wanted page', async () => {
  const { address } = open('/app');
  await title('Sign in to Nodewatch');
  follow('Forgot password?');
  await title('Forgot your password?');
  expect(address()).toBe('/forgot-password?returnTo=%2Fapp');
  expect(document.title).toBe('Forgot your password? · Nodewatch');
  expect(document.activeElement).toBe(screen.getByRole('main'));
  follow('Back to sign in');
  await title('Sign in to Nodewatch');
  expect(address()).toBe('/login?returnTo=%2Fapp');
});

test('the answer is the same for known and unknown addresses and promises nothing', async () => {
  const pages: string[] = [];
  for (const email of ['alex@example.com', 'none@example.com']) {
    const { unmount } = open('/forgot-password');
    await title('Forgot your password?');
    request(` ${email} `);
    send2();
    await title('Check your email');
    expect(server.last(FORGOT).body).toEqual({ email });
    pages.push(
      screen
        .getByRole('main')
        .innerHTML.replaceAll(email, 'ADDRESS')
        .replaceAll(/in \d+ s/g, 'in N s'),
    );
    unmount();
  }
  // Once for each, although the form was sent twice.
  expect(server.count(FORGOT)).toBe(2);
  expect(pages[0]).toBe(pages[1]);
  expect(pages[0]).toMatch(/If .*ADDRESS.* has an account/);
  expect(pages[0]).not.toMatch(/was sent|we sent|has been sent|no account/i);
});
const send2 = () => {
  const form = screen.queryByRole('form', { name: 'Send reset link' });
  if (form) fireEvent.submit(form);
};

test('the address is checked before it is sent', async () => {
  open('/forgot-password');
  await title('Forgot your password?');
  request('');
  expect(errorOf('Email address')).toBe('Enter your email address.');
  expect(document.activeElement).toBe(field('Email address'));
  request('sam@example');
  expect(errorOf('Email address')).toBe('Use the form name@example.com.');
  expect(server.count(FORGOT)).toBe(0);
});

test('the result keeps the pause and takes requests for another email', async () => {
  open('/forgot-password');
  await title('Forgot your password?');
  useFakeClock();
  request('alex@example.com');
  await title('Check your email');
  expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Check your email' }));
  expect(button('Resend reset link').getAttribute('aria-disabled')).toBe('true');
  click('Resend reset link');
  expect(server.count(FORGOT)).toBe(1);
  await pass(61_000);
  // React can show the new state a moment after the clock has moved.
  await waitFor(() => expect(button('Resend reset link').getAttribute('aria-disabled')).toBeNull());
  click('Resend reset link');
  await shown(/If this address has an account, we’ll send a new link/);
  expect(server.count(FORGOT)).toBe(2);
  expect(server.last(FORGOT).body).toEqual({ email: 'alex@example.com' });
  expect(button('Resend reset link').getAttribute('aria-disabled')).toBe('true');
});

test('after a reload, the result no longer knows the address and asks for it', async () => {
  const { router, unmount } = open('/forgot-password');
  await title('Forgot your password?');
  request('alex@example.com');
  await title('Check your email');
  const state = await keptResult(router);
  unmount();
  open({ pathname: '/forgot-password', state });
  await title('Check your email');
  expect(document.body.textContent).toContain('If your address has an account');
  expect(document.body.textContent).not.toContain('alex');
  expect(field('Email address').value).toBe('');
  follow('Start again');
  await title('Forgot your password?');
});

test.each([
  ['no connection', refuse, /The server could not be reached/],
  ['no database', () => apiError(503, 'DATABASE_UNAVAILABLE'), /temporarily unavailable/],
  ['an unexpected error', () => apiError(500, 'INTERNAL_SERVER_ERROR'), /Something went wrong/],
])('after %s, the address stays and can be sent again', async (_name, answer, text) => {
  server.plan(FORGOT, answer);
  open('/forgot-password');
  await title('Forgot your password?');
  request('alex@example.com');
  await shown(text);
  expect(field('Email address').value).toBe('alex@example.com');
  expect(server.count(FORGOT)).toBe(1);
  request('alex@example.com');
  await title('Check your email');
});

test('after too many requests, the form waits as long as the API says', async () => {
  server.plan(FORGOT, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '600' }));
  open('/forgot-password');
  await title('Forgot your password?');
  request('alex@example.com');
  await shown('Too many attempts. Try again in 10 minutes.');
  request('robin@example.com');
  expect(server.count(FORGOT)).toBe(1);
});

test.each([
  ['/forgot-password', FORGOT, 'Send reset link'],
  ['/login', 'POST /auth/login', 'Sign in'],
] as const)(
  'at %s, the waiting time counts down and then nothing is left of it',
  async (path, name, label) => {
    server.plan(name, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '600' }));
    open(path);
    const form = await screen.findByRole('form', { name: label });
    useFakeClock();
    enter('Email address', 'alex@example.com');
    if (path === '/login') enter('Password', PASSWORD);
    fireEvent.submit(form);
    await shown('Too many attempts. Try again in 10 minutes.');
    expect(button(label).textContent).toContain('Try again in 10 min');
    await pass(8 * 60_000);
    await shown('Too many attempts. Try again in 2 minutes.');
    await pass(121_000);
    const message = screen.getByText(/Too many attempts/).closest('[data-open]');
    await waitFor(() => expect(message?.getAttribute('data-open')).toBe('false'));
    expect(button(label).getAttribute('aria-disabled')).toBeNull();
    fireEvent.submit(form);
    await waitFor(() => expect(server.count(name)).toBe(2));
  },
);

test('a signed-in user can ask for a link too', async () => {
  // The notice about a changed password leads here, in any browser.
  server.rememberUser('robin');
  const { address } = open('/forgot-password');
  await screen.findByRole('link', { name: 'Open Nodewatch' });
  expect(address()).toBe('/forgot-password');
  request('alex@example.com');
  await title('Check your email');
  expect(linkTo('Open Nodewatch')).toBe('/app');
});

// The link

test('opening the link uses nothing up, and the form sends only what is needed, once', async () => {
  openLink();
  await resetTitle();
  expect(document.title).toBe('Reset your password · Nodewatch');
  expect(server.count(RESET)).toBe(0);
  choose();
  send();
  send();
  await title('Password updated');
  expect(server.count(RESET)).toBe(1);
  // Neither trimmed nor with the confirmation.
  expect(server.last(RESET).body).toEqual({ token: TOKEN, newPassword: SECRET });
  expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Password updated' }));
  expect(document.title).toBe('Password updated · Nodewatch');
  expect(document.querySelector('input:not([type=radio])')).toBeNull();
});

test('the change signs nobody in, and only the new password works', async () => {
  openLink();
  await resetTitle();
  choose();
  send();
  await title('Password updated');
  expect(server.count('POST /auth/login')).toBe(0);
  expect(server.cookie).toBeUndefined();
  follow('Continue to sign in');
  await title('Sign in to Nodewatch');
  const signIn = (password: string) => {
    enter('Email address', 'alex@example.com');
    enter('Password', password);
    fireEvent.submit(screen.getByRole('form', { name: 'Sign in' }));
  };
  signIn(PASSWORD);
  await shown('The email address or password is incorrect.');
  signIn(SECRET);
  await title('Welcome, alex');
});

test('neither the token nor the password is kept or shown anywhere', async () => {
  const log = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
    vi.spyOn(console, level),
  );
  const length = window.history.length;
  server.rememberUser();
  const { router } = openLink();
  await resetTitle();
  const check = () => {
    const kept = JSON.stringify([
      window.location.href,
      window.history.state,
      router.state.location,
      { ...localStorage },
      { ...sessionStorage },
      messages,
      log.map(({ mock }) => mock.calls.map(String)),
      document.documentElement.outerHTML,
    ]);
    expect(kept).not.toContain(TOKEN);
    expect(kept).not.toContain(SECRET.trim());
  };
  expect(window.location.pathname + window.location.search).toBe('/reset-password');
  expect(window.history.length).toBe(length);
  choose();
  check();
  expect(readLinkToken('/reset-password')).toBe(TOKEN);
  // A link for one purpose is nothing to the other page.
  expect(readLinkToken('/verify-email')).toBeUndefined();
  send();
  await title('Password updated');
  check();
  expect(readLinkToken('/reset-password')).toBeUndefined();
  const others = JSON.stringify(server.requests.filter(({ name }) => name !== RESET));
  expect(others).not.toContain(TOKEN);
  expect(others).not.toContain(SECRET.trim());
});

test.each(['', '?token='])('without a token (%s), a new link can be requested', async (search) => {
  openLink(search);
  await title('Open the link in your email');
  expect(screen.queryByLabelText('New password')).toBeNull();
  expect(linkTo('Back to sign in')).toBe('/login');
  follow('Request a new link');
  await title('Forgot your password?');
  expect(server.count(RESET)).toBe(0);
});

test('unknown, used, replaced and expired links get the same page', async () => {
  const pages: string[] = [];
  for (const token of ['unknown', TOKEN]) {
    // The API gives the same answer for all of them.
    server.linkOwners.clear();
    const { unmount } = openLink(`?token=${token}`);
    await resetTitle();
    choose();
    send();
    await title('This link doesn’t work');
    pages.push(screen.getByRole('main').innerHTML);
    unmount();
  }
  expect(pages[0]).toBe(pages[1]);
  expect(readLinkToken('/reset-password')).toBeUndefined();
});

// The new password

test('the password is checked like in the registration', async () => {
  openLink();
  await resetTitle();
  send();
  expect(errorOf('New password')).toBe('Enter a password.');
  expect(errorOf('Confirm new password')).toBe('Enter the password again.');
  expect(document.activeElement).toBe(field('New password'));
  choose('a'.repeat(14));
  send();
  expect(errorOf('New password')).toBe('Use at least 15 characters.');
  choose(SECRET, SECRET.trim());
  send();
  expect(errorOf('New password')).toBeUndefined();
  expect(errorOf('Confirm new password')).toBe('The passwords do not match.');
  expect(document.activeElement).toBe(field('Confirm new password'));
  enter('Confirm new password', SECRET);
  await shown('The passwords match.');
  choose('a'.repeat(129));
  expect(errorOf('New password')).toBe('Use up to 128 characters.');
  expect(server.count(RESET)).toBe(0);
});

test('password managers recognize the form, and both passwords can be shown', async () => {
  openLink();
  await resetTitle();
  const both = [field('New password'), field('Confirm new password')];
  expect(both.map(({ autocomplete }) => autocomplete)).toEqual(['new-password', 'new-password']);
  expect(screen.getByRole<HTMLFormElement>('form').method).toBe('post');
  click('Show password');
  expect(both.map(({ type }) => type)).toEqual(['text', 'password']);
  click('Show password confirmation');
  choose();
  send();
  expect(both.map(({ type }) => type)).toEqual(['password', 'password']);
  await title('Password updated');
});

test('a password that only the API rejects can be corrected', async () => {
  const errors = [{ field: 'newPassword', messages: ['newPassword must be longer'] }];
  server.plan(RESET, () =>
    json({ ...errorBody({ statusCode: 400, code: 'VALIDATION_ERROR' }), errors }, 400),
  );
  openLink();
  await resetTitle();
  choose();
  send();
  await waitFor(() => expect(errorOf('New password')).toBe('Choose another password.'));
  expect(document.body.textContent).not.toContain('must be longer');
  choose(`${SECRET}!`);
  send();
  await title('Password updated');
});

// Problems

test.each([
  ['no connection', refuse, /The server could not be reached/],
  ['no database', () => apiError(503, 'DATABASE_UNAVAILABLE'), /temporarily unavailable/],
  ['an unexpected error', () => apiError(500, 'INTERNAL_SERVER_ERROR'), /Something went wrong/],
])(
  'after %s, nothing is repeated without the user, and the link stays',
  async (_n, answer, text) => {
    server.plan(RESET, answer);
    openLink();
    await resetTitle();
    choose();
    send();
    await shown(text);
    expect(field('New password').value).toBe(SECRET);
    expect(server.count(RESET)).toBe(1);
    send();
    await title('Password updated');
    expect(server.count(RESET)).toBe(2);
  },
);

test('after too many attempts, the form waits', async () => {
  server.plan(RESET, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '600' }));
  openLink();
  await resetTitle();
  choose();
  send();
  await shown('Too many attempts. Try again in 10 minutes.');
  send();
  expect(server.count(RESET)).toBe(1);
});

test('when only the answer is lost, another attempt notices that the session is over', async () => {
  server.rememberUser();
  server.processAndLose(RESET);
  openLink();
  await screen.findByRole('link', { name: 'Open Nodewatch' });
  choose();
  send();
  await shown(/could not be reached/);
  send();
  await title('This link doesn’t work');
  screen.getByText('Already changed it?');
  expect(linkTo('Back to sign in')).toBe('/login');
});

// Sessions

test('a user of the same account is signed out here and in other tabs', async () => {
  const session = server.rememberUser();
  const otherTab = await openOtherTab();
  openLink();
  await screen.findByRole('link', { name: 'Open Nodewatch' });
  choose();
  send();
  await title('Password updated');
  expect(session.isActive).toBe(false);
  expect(linkTo('Continue to sign in')).toBe('/login');
  expect(document.body.textContent).not.toContain('another account');
  await waitFor(() => expect(otherTab.getState().status).toBe('unauthenticated'));
  // The message to the tabs names the session and nothing else.
  expect(messages).toEqual([{ type: 'ended', sessionId: session.id, reason: 'expired' }]);
});

test('an open page of the same account leads to signing in', async () => {
  server.rememberUser();
  const { address } = open('/app');
  await title('Welcome, alex');
  const otherTab = await openOtherTab();
  // As if the link had been used in the other tab.
  for (const session of server.sessions) session.isActive = false;
  await act(() => otherTab.revalidate());
  await title('Sign in to Nodewatch');
  screen.getByText('Your session has ended. Sign in again.');
  expect(address()).toBe('/login?returnTo=%2Fapp%2Fstart');
  expect(document.body.textContent).not.toMatch(/alex/i);
});

test('another account stays signed in and is named', async () => {
  const session = server.rememberUser('robin');
  const otherTab = await openOtherTab();
  openLink();
  await screen.findByRole('link', { name: 'Open Nodewatch' });
  choose();
  send();
  await title('Password updated');
  await screen.findByText(/signed in as robin@example.com, which is another account/);
  expect(session.isActive).toBe(true);
  expect(otherTab.getState().status).toBe('authenticated');
  expect(messages).toEqual([]);
  // Asked once more, because the link could have belonged to this account.
  expect(server.count(REFRESH)).toBe(3);
  follow('Continue to Nodewatch');
  await title('Welcome, robin');
});

test('the owner who signs in later is not taken for another account', async () => {
  openLink();
  await resetTitle();
  choose();
  send();
  await title('Password updated');
  const otherTab = new AuthSession(api);
  otherTabs.push(otherTab);
  await act(() => otherTab.signIn({ email: 'alex@example.com', password: SECRET }));
  await screen.findByRole('link', { name: 'Continue to Nodewatch' });
  await waitFor(() => expect(server.count('GET /auth/me')).toBeGreaterThan(0));
  await act(async () => {});
  expect(document.body.textContent).not.toContain('another account');
});

test('after a reload, the page still says that the password was changed', async () => {
  const { router, unmount } = openLink();
  await resetTitle();
  choose();
  send();
  await title('Password updated');
  const state = await keptResult(router);
  unmount();
  const { unmount: leave } = open({ pathname: '/reset-password', state });
  await title('Password updated');
  leave();
  // A new link in the same tab starts again.
  openLink('?token=another');
  await resetTitle();
});
