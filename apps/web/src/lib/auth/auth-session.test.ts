import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { api } from '@/lib/api/api';
import { FakeAuthServer, LIFETIME_SECONDS, PASSWORD, apiError } from '@/test/fake-auth-server';
import { removeLocks, setVisibility, stubChannels, stubLocks } from '@/test/fake-browser';
import { hang, json, refuse } from '@/test/mock-api';
import { SessionEndedError } from './auth-errors';
import { AuthSession } from './auth-session';

// These tests use a fake API, fake locks and fake channels.

const ALEX = { email: 'alex@example.com', password: PASSWORD };
const ROBIN = { email: 'robin@example.com', password: PASSWORD };
const REFRESH = 'POST /auth/refresh';
const LOGOUT = 'POST /auth/logout';
const RENEWAL_MS = (LIFETIME_SECONDS - 60) * 1000;
const ownerSchema = z.object({ owner: z.string() });

let server: FakeAuthServer;
let locks: ReturnType<typeof stubLocks>;
let messages: unknown[];
let tabs: AuthSession[];
let expectedReuse: number;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-01-01T12:00:00Z') });
  locks = stubLocks();
  messages = stubChannels();
  server = new FakeAuthServer();
  tabs = [];
  expectedReuse = 0;
});
afterEach(() => {
  for (const tab of tabs) tab.stop();
  removeLocks();
  setVisibility('visible');
  // Using a refresh token twice ends the session, so no test may cause it by accident.
  expect(server.reusedTokens).toBe(expectedReuse);
  expect(locks.mostRunning).toBeLessThanOrEqual(1);
});

const settle = (ms = 10) => vi.advanceTimersByTimeAsync(ms);

function createTab(): AuthSession {
  const tab = new AuthSession(api);
  tabs.push(tab);
  return tab;
}

async function openTab(): Promise<AuthSession> {
  const tab = createTab();
  tab.start();
  await settle();
  return tab;
}

async function signedInTab(): Promise<AuthSession> {
  const tab = await openTab();
  await tab.signIn(ALEX);
  await settle();
  return tab;
}

const status = (tab: AuthSession) => tab.getState().status;
const load = (tab: AuthSession) => tab.api.get('/items', { schema: ownerSchema });
const failure = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  );

// Signing in

test('signs in with the exact password and uses the token in protected requests', async () => {
  const tab = await signedInTab();
  expect(tab.getState()).toEqual({ status: 'authenticated', userId: 'alex' });
  expect(server.last('POST /auth/login').body).toEqual(ALEX);
  expect(server.last('POST /auth/login').init.credentials).toBe('include');
  expect(await load(tab)).toEqual({ owner: 'alex' });
  expect(server.last('GET /items').headers['Authorization']).toMatch(/^Bearer header\./);
});

test('rejected credentials change nothing and cause no refresh', async () => {
  const tab = await openTab();
  const before = server.count(REFRESH);
  const error = await failure(tab.signIn({ ...ALEX, password: 'wrong' }));
  expect(error).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  expect(status(tab)).toBe('unauthenticated');
  expect(server.count(REFRESH)).toBe(before);
  expect(server.count('POST /auth/login')).toBe(1);
});

test('keeps tokens out of browser storage, the state and messages', async () => {
  const tab = await signedInTab();
  const signedIn = tab.getState();
  await tab.signOut();
  // Opening without a session, signing in and signing out.
  expect(messages).toHaveLength(3);
  const visible = JSON.stringify([signedIn, messages, { ...localStorage, ...sessionStorage }]);
  expect(visible).not.toMatch(/header\.|refresh-|Bearer|Ünicode|example\.com/);
});

// Restoring

test('restores a session with one refresh, also when started twice as in StrictMode', async () => {
  server.rememberUser();
  const tab = createTab();
  tab.start();
  tab.stop();
  tab.start();
  expect(status(tab)).toBe('initializing');
  await settle();
  expect(tab.getState()).toEqual({ status: 'authenticated', userId: 'alex' });
  expect(server.count(REFRESH)).toBe(1);
  const { headers, init } = server.last(REFRESH);
  expect(headers['X-CSRF-Protection']).toBe('1');
  expect(init).toMatchObject({ credentials: 'include', keepalive: true, redirect: 'error' });
});

test('knows that there is no session, and sends no protected requests then', async () => {
  const tab = await openTab();
  expect(tab.getState()).toEqual({ status: 'unauthenticated' });
  expect(await failure(load(tab))).toBeInstanceOf(SessionEndedError);
  expect(server.count('GET /items')).toBe(0);
});

test('requests wait until the session is restored', async () => {
  server.rememberUser();
  expect(await load(createTab())).toEqual({ owner: 'alex' });
  expect(server.count(REFRESH)).toBe(1);
});

test('retries by itself when the API has not used the token', async () => {
  server.rememberUser();
  server.plan(REFRESH, () => apiError(503, 'DATABASE_UNAVAILABLE'));
  const tab = await openTab();
  expect(status(tab)).toBe('unavailable');
  await settle(30_000);
  expect(status(tab)).toBe('authenticated');
});

test('waits as long as a rate limit demands', async () => {
  server.rememberUser();
  server.plan(REFRESH, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '120' }));
  const tab = await openTab();
  await settle(119_000);
  expect(await failure(load(tab))).toMatchObject({ code: 'RATE_LIMITED' });
  expect(server.count(REFRESH)).toBe(1);
  await settle(2_000);
  expect(status(tab)).toBe('authenticated');
});

test.each([
  ['a lost connection', refuse],
  ['a server error', () => apiError(500, 'INTERNAL_SERVER_ERROR')],
  ['a proxy error', () => new Response('Bad gateway', { status: 502 })],
  ['an unexpected answer', () => json({})],
])('after %s, only the user can repeat a refresh', async (_name, answer) => {
  server.rememberUser();
  server.plan(REFRESH, answer);
  const tab = await openTab();
  expect(status(tab)).toBe('unavailable');
  setVisibility('visible');
  await settle(3_600_000);
  expect(await failure(load(tab))).toMatchObject({ name: 'ApiError' });
  expect(server.count(REFRESH)).toBe(1);
  await tab.retry();
  expect(status(tab)).toBe('authenticated');
});

test('a refresh times out', async () => {
  server.rememberUser();
  server.plan(REFRESH, () => hang(server.requests.at(-1)?.init ?? {}));
  const tab = await openTab();
  expect(status(tab)).toBe('initializing');
  await settle(15_000);
  expect(tab.getState()).toMatchObject({ status: 'unavailable', problem: { kind: 'timeout' } });
});

test('a refresh whose answer was lost requires signing in again', async () => {
  const session = server.rememberUser();
  server.processAndLose(REFRESH);
  const tab = await openTab();
  expect(status(tab)).toBe('unavailable');
  await tab.retry();
  expect(status(tab)).toBe('unauthenticated');
  expect(session.isActive).toBe(false);
  // The user asked to repeat it.
  expectedReuse = 1;
});

// Renewing

test('renews the token shortly before it expires', async () => {
  await signedInTab();
  const before = server.count(REFRESH);
  await settle(RENEWAL_MS - 1000);
  expect(server.count(REFRESH)).toBe(before);
  await settle(2000);
  expect(server.count(REFRESH)).toBe(before + 1);
  await settle(RENEWAL_MS);
  expect(server.count(REFRESH)).toBe(before + 2);
});

test('a hidden tab renews the token when it becomes visible', async () => {
  await signedInTab();
  const before = server.count(REFRESH);
  setVisibility('hidden');
  await settle(3_600_000);
  expect(server.count(REFRESH)).toBe(before);
  setVisibility('visible');
  await settle();
  expect(server.count(REFRESH)).toBe(before + 1);
});

test('stop removes timers and listeners', async () => {
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  tab.stop();
  expect(vi.getTimerCount()).toBe(0);
  await settle(3_600_000);
  setVisibility('visible');
  await settle();
  expect(server.count(REFRESH)).toBe(before);
});

test('requests that fail together share one refresh and are repeated once', async () => {
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  server.forgetAccessTokens();
  const results = await Promise.all([load(tab), load(tab), load(tab), tab.api.post('/items')]);
  expect(results.slice(0, 3)).toEqual(Array(3).fill({ owner: 'alex' }));
  expect(server.count(REFRESH)).toBe(before + 1);
  expect(server.count('GET /items')).toBe(6);
  expect(server.count('POST /items')).toBe(2);
});

test('requests that fail together share a failing refresh too', async () => {
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  server.forgetAccessTokens();
  server.plan(REFRESH, () => apiError(503, 'DATABASE_UNAVAILABLE'));
  const errors = await Promise.all([failure(load(tab)), failure(load(tab))]);
  expect(errors).toMatchObject(Array(2).fill({ code: 'DATABASE_UNAVAILABLE' }));
  expect(server.count(REFRESH)).toBe(before + 1);
});

test('requests of a signed-in user respect the rate limit of the refresh', async () => {
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  server.forgetAccessTokens();
  server.plan(REFRESH, () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '60' }));
  for (let i = 0; i < 3; i++) {
    expect(await failure(load(tab))).toMatchObject({ code: 'RATE_LIMITED' });
  }
  expect(server.count(REFRESH)).toBe(before + 1);
  await settle(61_000);
  expect(await load(tab)).toEqual({ owner: 'alex' });
});

test('gives up when the renewed token is rejected too', async () => {
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  const reject = () => apiError(401, 'UNAUTHORIZED');
  server.plan('GET /items', reject, reject, reject);
  expect(await failure(load(tab))).toMatchObject({ code: 'UNAUTHORIZED' });
  expect(server.count('GET /items')).toBe(2);
  expect(server.count(REFRESH)).toBe(before + 1);
});

test('other errors cause neither a refresh nor a repetition', async () => {
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  server.plan('GET /items', () => apiError(403, 'EMAIL_NOT_VERIFIED'), refuse);
  expect(await failure(load(tab))).toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
  expect(await failure(load(tab))).toMatchObject({ kind: 'network' });
  expect(server.count('GET /items')).toBe(2);
  expect(server.count(REFRESH)).toBe(before);
});

test('an invalid refresh token ends the session', async () => {
  const tab = await signedInTab();
  const ended = vi.fn();
  tab.onEnd(ended);
  for (const session of server.sessions) session.isActive = false;
  expect(await failure(load(tab))).toBeInstanceOf(SessionEndedError);
  expect(tab.getState()).toEqual({ status: 'unauthenticated', reason: 'expired' });
  expect(ended).toHaveBeenCalledOnce();
});

test('stays signed in while the token cannot be renewed', async () => {
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  server.plan(REFRESH, refuse);
  await settle(RENEWAL_MS);
  expect(tab.getState()).toMatchObject({ status: 'authenticated', problem: { kind: 'network' } });
  // The old token still has a minute.
  expect(await load(tab)).toEqual({ owner: 'alex' });
  await settle(60_000);
  expect(await failure(load(tab))).toMatchObject({ kind: 'network' });
  expect(server.count(REFRESH)).toBe(before + 1);
  await tab.retry();
  expect(tab.getState()).toEqual({ status: 'authenticated', userId: 'alex' });
});

// Signing out

test('signs out with the CSRF header and forgets the token', async () => {
  const tab = await signedInTab();
  await tab.signOut();
  const { headers, init } = server.last(LOGOUT);
  expect(headers).toMatchObject({ 'X-CSRF-Protection': '1' });
  expect(headers['Authorization']).toMatch(/^Bearer /);
  expect(init.credentials).toBe('include');
  expect(tab.getState()).toEqual({ status: 'unauthenticated', reason: 'signed-out' });
  expect(await failure(load(tab))).toBeInstanceOf(SessionEndedError);
});

test('reports a failed sign-out instead of hiding a session that continues', async () => {
  const tab = await signedInTab();
  server.plan(LOGOUT, refuse);
  expect(await failure(tab.signOut())).toMatchObject({ kind: 'network' });
  expect(status(tab)).toBe('authenticated');
  await tab.signOut();
  expect(status(tab)).toBe('unauthenticated');
});

test('signs out of all devices, also with an expired token', async () => {
  const other = server.rememberUser();
  server.cookie = undefined;
  const tab = await signedInTab();
  server.forgetAccessTokens();
  await tab.signOutEverywhere();
  expect(other.isActive).toBe(false);
  expect(tab.getState()).toEqual({ status: 'unauthenticated', reason: 'signed-out' });
});

test('changing the password ends the session, a wrong password does not', async () => {
  const tab = await signedInTab();
  const passwords = { currentPassword: PASSWORD, newPassword: ' b ' };
  server.plan('POST /auth/change-password', () => apiError(400, 'INVALID_CURRENT_PASSWORD'));
  const error = await failure(tab.changePassword(passwords));
  expect(error).toMatchObject({ code: 'INVALID_CURRENT_PASSWORD' });
  expect(status(tab)).toBe('authenticated');
  expect(await tab.changePassword(passwords)).toEqual({ message: 'Done' });
  expect(server.last('POST /auth/change-password').body).toEqual(passwords);
  expect(tab.getState()).toEqual({ status: 'unauthenticated', reason: 'password-changed' });
});

test('a request that fails meanwhile does not hide the success of a password change', async () => {
  const tab = await signedInTab();
  const change = tab.changePassword({ currentPassword: PASSWORD, newPassword: 'b' });
  server.plan('GET /items', () => apiError(401, 'UNAUTHORIZED'));
  const [result, error] = await Promise.all([change, failure(load(tab))]);
  expect(result).toEqual({ message: 'Done' });
  expect(error).toBeInstanceOf(SessionEndedError);
});

test('revoking another session keeps this one, revoking the current one signs out', async () => {
  const other = server.rememberUser();
  server.cookie = undefined;
  const tab = await signedInTab();
  await tab.revokeSession(other.id);
  expect(other.isActive).toBe(false);
  expect(status(tab)).toBe('authenticated');
  expect(await failure(tab.revokeSession(other.id))).toMatchObject({ code: 'SESSION_NOT_FOUND' });
  await tab.revokeSession(server.sessions.at(-1)?.id ?? '');
  expect(tab.getState()).toEqual({ status: 'unauthenticated', reason: 'signed-out' });
});

test('answers that arrive after signing out are rejected', async () => {
  const tab = await signedInTab();
  let answer = (_response: Response) => {};
  server.plan('GET /items', () => new Promise((resolve) => (answer = resolve)));
  const late = failure(load(tab));
  await settle();
  await tab.signOut();
  answer(json({ owner: 'alex' }));
  expect(await late).toBeInstanceOf(SessionEndedError);
  expect(status(tab)).toBe('unauthenticated');
});

test('a refresh that was waiting cannot restore a session after signing out', async () => {
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  // Fails while the request to sign out is still running.
  server.plan('GET /items', () => apiError(401, 'UNAUTHORIZED'));
  const [, error] = await Promise.all([tab.signOut(), failure(load(tab))]);
  expect(error).toBeInstanceOf(SessionEndedError);
  await settle();
  expect(status(tab)).toBe('unauthenticated');
  expect(server.count(REFRESH)).toBe(before);
});

// Tabs

test('tabs refresh one after the other', async () => {
  server.rememberUser();
  const opened = [createTab(), createTab(), createTab(), createTab()];
  for (const tab of opened) tab.start();
  await settle();
  expect(opened.map(status)).toEqual(Array(4).fill('authenticated'));
  server.forgetAccessTokens();
  await Promise.all(opened.map(load));
  // The timers of all tabs run in the same moment.
  await settle(RENEWAL_MS + 1000);
  expect(server.count(REFRESH)).toBe(12);
  expect(server.sessions).toMatchObject([{ userId: 'alex', isActive: true }]);
});

test('signing in and out applies to the other tabs', async () => {
  const [first, second] = [await openTab(), await openTab()];
  await first.signIn(ALEX);
  await settle();
  expect(second.getState()).toEqual({ status: 'authenticated', userId: 'alex' });
  await second.signOut();
  await settle();
  expect(first.getState()).toEqual({ status: 'unauthenticated', reason: 'signed-out' });
});

test('a tab that opens without a session makes the others check theirs', async () => {
  const signedIn = await signedInTab();
  const other = await openTab();
  await other.signOut();
  await settle();
  // Nobody is signed in, so another visitor causes no requests in the other tabs.
  const before = server.count(REFRESH);
  await openTab();
  expect(server.count(REFRESH)).toBe(before + 1);

  await signedIn.signIn(ALEX);
  await settle();
  server.cookie = undefined;
  await openTab();
  await settle();
  expect(signedIn.getState()).toEqual({ status: 'unauthenticated', reason: 'expired' });
});

test('messages about an old session, or from another version, change nothing', async () => {
  const tab = await signedInTab();
  const sessionId = server.sessions[0]?.id;
  await tab.signOut();
  await tab.signIn(ALEX);
  const channel = new BroadcastChannel('nodewatch-auth');
  channel.postMessage({ type: 'ended', sessionId, reason: 'signed-out' });
  channel.postMessage({ type: 'unknown' });
  await settle();
  expect(status(tab)).toBe('authenticated');
});

test('requests of one user are not repeated for another one', async () => {
  const first = await signedInTab();
  const second = await openTab();
  const ended = vi.fn();
  first.onEnd(ended);
  // The first tab misses the messages, as if it had been suspended.
  first.stop();
  stubChannels();
  await second.signOut();
  await second.signIn(ROBIN);
  const error = await failure(first.api.post('/items', { body: { name: 'Written by Alex' } }));
  expect(error).toBeInstanceOf(SessionEndedError);
  expect(server.count('POST /items')).toBe(1);
  expect(ended).toHaveBeenCalledOnce();
  expect(first.getState()).toEqual({ status: 'authenticated', userId: 'robin' });
  expect(await load(first)).toEqual({ owner: 'robin' });
});

test('without Web Locks and channels, a tab refreshes only on demand', async () => {
  removeLocks();
  vi.stubGlobal('BroadcastChannel', undefined);
  const tab = await signedInTab();
  const before = server.count(REFRESH);
  await settle(RENEWAL_MS + 30_000);
  expect(server.count(REFRESH)).toBe(before);
  await Promise.all([load(tab), load(tab)]);
  expect(server.count(REFRESH)).toBe(before + 1);
  await tab.signOut();
  expect(status(tab)).toBe('unauthenticated');
});
