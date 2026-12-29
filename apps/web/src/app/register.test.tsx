import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { apiError, FakeAuthServer } from '@/test/fake-auth-server';
import { removeLocks, stubChannels, stubLocks } from '@/test/fake-browser';
import { keptResult } from '@/test/kept-result';
import { errorBody, json, refuse } from '@/test/mock-api';
import { App } from './app';
import { routes } from './router/routes';

// The real pages and routes with a fake API.

const REGISTER = 'POST /auth/register';
const SECRET = '  sieben Zwerge 🔑 ';

let server: FakeAuthServer;

// Compiling the pages can take longer than a query waits, when the computer is busy.
beforeAll(() =>
  Promise.all([
    import('@/pages/landing-page'),
    import('@/pages/login-page'),
    import('@/pages/register-page'),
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
});
afterEach(removeLocks);

function open(...entries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries });
  const view = render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  return {
    ...view,
    router,
    address: () => router.state.location.pathname + router.state.location.search,
  };
}

const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const formTitle = () => title('Create your account');
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const enter = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const submit = () => fireEvent.submit(screen.getByRole('form', { name: 'Create your account' }));
const VALID = {
  'First name': ' Zoë ',
  'Last name': 'Ńowak-李',
  'Email address': 'zoe@example.com',
  Password: SECRET,
  'Confirm password': SECRET,
};
function register(changes: Partial<typeof VALID> = {}) {
  for (const [label, value] of Object.entries({ ...VALID, ...changes })) enter(label, value);
  submit();
}
/** The error that belongs to a field, for everybody who cannot see it. */
const errorOf = (label: string) => {
  const input = field(label);
  if (input.getAttribute('aria-invalid') !== 'true') return undefined;
  const ids = input.getAttribute('aria-describedby')?.split(' ') ?? [];
  return document.getElementById(ids.find((id) => id.endsWith('-error')) ?? '')?.textContent;
};
const formProblem = (text: string | RegExp) =>
  waitFor(() => {
    const shown = within(screen.getByRole('alert')).getByText(text);
    expect(shown.closest('[data-open]')?.getAttribute('data-open')).toBe('true');
  });

// Accepted

test('a registration is sent once, without the confirmation, and does not sign in', async () => {
  const { address, router } = open('/register');
  await formTitle();
  expect(document.title).toBe('Create your account · Nodewatch');
  register();
  submit();
  await title('Check your email');
  expect(server.count(REGISTER)).toBe(1);
  // Trimmed like in the API, except for the password.
  expect(server.last(REGISTER).body).toEqual({
    firstName: 'Zoë',
    lastName: 'Ńowak-李',
    email: 'zoe@example.com',
    password: SECRET,
  });
  expect(document.title).toBe('Check your email · Nodewatch');
  expect(server.count('POST /auth/login')).toBe(0);
  expect(server.cookie).toBeUndefined();
  // Screen readers continue with the result.
  const result = screen.getByRole('group', { name: 'Check your email' });
  expect(document.activeElement).toBe(result);

  // Nothing of the form remains anywhere.
  expect(address()).toBe('/register');
  const kept = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, router.state.location]);
  expect(kept).not.toMatch(/Zwerge|zoe|Zoë/);
  expect(document.querySelector('input:not([type=radio])')).toBeNull();
});

test('the result is the same for known addresses and promises nothing', async () => {
  const texts: string[] = [];
  for (const email of ['alex@example.com', 'new1@example.com']) {
    const { unmount } = open('/register');
    await formTitle();
    register({ 'Email address': email });
    await title('Check your email');
    texts.push(screen.getByRole('main').innerHTML.replaceAll(email, 'ADDRESS'));
    unmount();
  }
  expect(texts[0]).toBe(texts[1]);
  expect(texts[0]).toMatch(/If .*ADDRESS.* can be registered/);
  expect(texts[0]).not.toMatch(/was created|has been|we sent|already registered/i);
  expect(server.users.get('alex@example.com')?.password).not.toBe(SECRET);
});

test('the result survives a reload without the address, and leads on', async () => {
  const { router, address } = open('/', '/register');
  await formTitle();
  register();
  await title('Check your email');
  await keptResult(router);
  // The entry with the form was replaced, so nobody returns to it by accident.
  await act(() => router.navigate(-1));
  await title('Know it’s down. Know who’s on it.');
  await act(() => router.navigate(1));
  await title('Check your email');
  expect(document.body.textContent).toContain('If your address can be registered');

  fireEvent.click(screen.getByRole('link', { name: 'Go to sign in' }));
  await title('Sign in to Nodewatch');
  expect(address()).toBe('/login');
  await act(() => router.navigate(-1));
  fireEvent.click(await screen.findByRole('link', { name: 'Start again' }));
  await formTitle();
  expect(field('Email address').value).toBe('');
});

test('the new account can sign in before the address is verified', async () => {
  open('/register');
  await formTitle();
  register();
  fireEvent.click(await screen.findByRole('link', { name: 'Go to sign in' }));
  await title('Sign in to Nodewatch');
  enter('Email address', 'zoe@example.com');
  enter('Password', SECRET);
  fireEvent.submit(screen.getByRole('form', { name: 'Sign in' }));
  await title('Welcome, Zoë');
  screen.getByRole('heading', { name: 'Verify your email address first' });
});

// Checks

test('missing entries are named only after an attempt, from the first on', async () => {
  open('/register');
  await formTitle();
  for (const label of Object.keys(VALID)) {
    fireEvent.focus(field(label));
    fireEvent.blur(field(label));
  }
  expect(Object.keys(VALID).map(errorOf)).toEqual(Array(5).fill(undefined));
  submit();
  expect(Object.keys(VALID).map(errorOf)).toEqual([
    'Enter your first name.',
    'Enter your last name.',
    'Enter your email address.',
    'Enter a password.',
    'Enter the password again.',
  ]);
  expect(document.activeElement).toBe(field('First name'));
  enter('First name', 'Z');
  expect(errorOf('First name')).toBeUndefined();
  expect(errorOf('Last name')).toBeDefined();
  expect(server.count(REGISTER)).toBe(0);
});

test('mistakes are named when a field is left, and forgotten when solved', async () => {
  open('/register');
  await formTitle();
  enter('Email address', 'zoe@');
  expect(errorOf('Email address')).toBeUndefined();
  fireEvent.blur(field('Email address'));
  expect(errorOf('Email address')).toBe('Use the form name@example.com.');
  enter('Email address', 'zoe@example.com');
  expect(errorOf('Email address')).toBeUndefined();

  enter('Password', SECRET);
  enter('Confirm password', SECRET.trim());
  expect(errorOf('Confirm password')).toBeUndefined();
  fireEvent.blur(field('Confirm password'));
  expect(errorOf('Confirm password')).toBe('The passwords do not match.');
  enter('Confirm password', SECRET);
  expect(errorOf('Confirm password')).toBeUndefined();
  screen.getByText('The passwords match.');
  // Changing the first one afterwards counts too.
  enter('Password', `${SECRET}!`);
  fireEvent.blur(field('Password'));
  expect(errorOf('Confirm password')).toBe('The passwords do not match.');
  submit();
  expect(server.count(REGISTER)).toBe(0);
});

test('the requirement shows the length, and announces only that it is met', async () => {
  open('/register');
  await formTitle();
  const filled = () => document.querySelectorAll('[data-filled=true]').length;
  const isAnnounced = () => screen.queryByText('The password is long enough.') !== null;
  expect(field('Password').getAttribute('aria-describedby')).toBe('password-requirement');
  screen.getByText('15 or more characters');
  // An emoji is one character, like in the API.
  enter('Password', '🔑🔑🔑');
  expect([filled(), isAnnounced()]).toEqual([3, false]);
  enter('Password', 'a'.repeat(14));
  expect([filled(), isAnnounced()]).toEqual([14, false]);
  enter('Password', 'a'.repeat(15));
  expect([filled(), isAnnounced()]).toEqual([15, true]);
  // A long text that was pasted is not cut without notice.
  enter('Password', 'a'.repeat(129));
  expect(field('Password').value).toHaveLength(129);
  expect(errorOf('Password')).toBe('Use up to 128 characters.');
});

test('both passwords have their own switch, and are hidden before they are sent', async () => {
  open('/register');
  await formTitle();
  const types = () => [field('Password').type, field('Confirm password').type];
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Show password');
  expect(types()).toEqual(['text', 'password']);
  click('Show password confirmation');
  click('Hide password');
  expect(types()).toEqual(['password', 'text']);
  click('Show password');
  register();
  expect(types()).toEqual(['password', 'password']);
  await title('Check your email');
});

test('password managers recognize the form', async () => {
  open('/register');
  await formTitle();
  expect(Object.keys(VALID).map((label) => field(label).autocomplete)).toEqual([
    'given-name',
    'family-name',
    'username',
    'new-password',
    'new-password',
  ]);
  expect(screen.getByRole<HTMLFormElement>('form').method).toBe('post');
});

// Problems

test('while it is sent, nothing can be changed or sent again', async () => {
  open('/register');
  await formTitle();
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  server.plan(REGISTER, async () => {
    await waiting;
    return json({ message: 'Done' }, 202);
  });
  register();
  const button = await screen.findByRole('button', { name: 'Sending…' });
  expect(button.getAttribute('aria-disabled')).toBe('true');
  expect(Object.keys(VALID).every((label) => field(label).readOnly)).toBe(true);
  fireEvent.click(button);
  submit();
  expect(server.count(REGISTER)).toBe(1);
  answer();
  await title('Check your email');
});

test('an answer that arrives later brings nobody back', async () => {
  const { router } = open('/register');
  await formTitle();
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  server.plan(REGISTER, async () => {
    await waiting;
    return json({ message: 'Done' }, 202);
  });
  register();
  fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));
  await title('Sign in to Nodewatch');
  await act(async () => {
    answer();
    await waiting;
  });
  expect(router.state.location.pathname).toBe('/login');
});

test('entries that only the API rejects are named at their field, in our words', async () => {
  open('/register');
  await formTitle();
  const errors = [{ field: 'email', messages: ['email must be an email'] }];
  server.plan(REGISTER, () =>
    json({ ...errorBody({ statusCode: 400, code: 'VALIDATION_ERROR' }), errors }, 400),
  );
  register();
  await waitFor(() => expect(errorOf('Email address')).toBe('Use the form name@example.com.'));
  expect(document.activeElement).toBe(field('Email address'));
  expect(document.body.textContent).not.toContain('must be an email');
  enter('Email address', 'zoe@example.org');
  expect(errorOf('Email address')).toBeUndefined();
  submit();
  await title('Check your email');
});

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
])('after %s, the entries stay and can be sent again', async (_name, answer, text) => {
  open('/register');
  await formTitle();
  server.plan(REGISTER, answer);
  register();
  await formProblem(text);
  expect(field('Email address').value).toBe('zoe@example.com');
  submit();
  await title('Check your email');
  expect(server.count(REGISTER)).toBe(2);
});

test('after too many attempts, the form waits', async () => {
  open('/register');
  await formTitle();
  server.plan(REGISTER, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '600' }));
  register();
  await formProblem('Too many attempts. Try again in 10 minutes.');
  submit();
  expect(server.count(REGISTER)).toBe(1);
});

// Navigation

test('signing in and registering lead to each other and keep the wanted page', async () => {
  const { router, address } = open('/app');
  await title('Sign in to Nodewatch');
  fireEvent.click(screen.getByRole('link', { name: 'Create an account' }));
  await formTitle();
  expect(address()).toBe('/register?returnTo=%2Fapp');
  expect(document.activeElement).toBe(screen.getByRole('main'));
  fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));
  await title('Sign in to Nodewatch');
  expect(address()).toBe('/login?returnTo=%2Fapp');
  await act(() => router.navigate(-1));
  await formTitle();
  await act(() => router.navigate(1));
  await title('Sign in to Nodewatch');
});

test('foreign destinations are not passed on', async () => {
  open('/register?returnTo=https%3A%2F%2Fevil.example%2F');
  await formTitle();
  expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
});

test('signed-in users are led to the application', async () => {
  server.rememberUser();
  const { address } = open('/register');
  await title('Welcome, alex');
  expect(address()).toBe('/app/start');
});

test('the start page leads to the form without asking for a session', async () => {
  open('/');
  const banner = within(await screen.findByRole('banner'));
  await screen.findByRole('heading', { level: 1 });
  const link = banner.getByRole('link', { name: 'Get started' });
  const closing = within(screen.getByRole('main')).getByRole('link', { name: 'Get started' });
  fireEvent.click(banner.getByRole('button', { name: 'Menu' }));
  const menu = within(await screen.findByRole('dialog', { name: 'Menu' }));
  const inMenu = menu.getByRole('link', { name: 'Get started' });
  for (const each of [link, closing, inMenu]) {
    expect(each.getAttribute('href')).toBe('/register');
  }
  // The demonstration stays within reach.
  menu.getByRole('link', { name: 'Run the outage' });
  expect(server.requests).toEqual([]);
  fireEvent.click(inMenu);
  await formTitle();
});
