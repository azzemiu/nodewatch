import { QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createQueryClient } from '@/app/providers/query-client';
import { hang, healthy, json, mockFetch, notReady, ready, refuse } from '@/test/mock-api';
import { SystemStatus } from './system-status';

type Respond = (init: RequestInit) => Response | Promise<Response>;

/** Answers can be changed while the page is open. */
function serve(health: Respond, readiness: Respond = ready) {
  const server = { health, readiness };
  const fetch = mockFetch((url, init) =>
    url.endsWith('/health/ready') ? server.readiness(init) : server.health(init),
  );
  return { server, fetch };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-01-01T12:00:00Z') });
});
afterEach(() => focusManager.setFocused(undefined));

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function show() {
  const view = render(
    <QueryClientProvider client={createQueryClient()}>
      <SystemStatus />
    </QueryClientProvider>,
  );
  await wait(10);
  return view;
}

const overall = () => screen.getByRole('status').textContent;
const service = (name: string) => {
  const heading = screen.getByRole('heading', { name });
  return within(heading.closest('li') ?? document.body);
};
const timeOf = (label: string) => screen.getByText(label).nextElementSibling;

test('reports a working system with measured times', async () => {
  const { fetch } = serve(healthy);
  await show();
  expect(overall()).toContain('System operational');
  service('API').getByText('Available');
  service('API').getByText(/^\d+ ms$/);
  service('PostgreSQL').getByText('Connected');
  service('PostgreSQL').getByText(/^\d+ ms$/);
  expect(timeOf('Last successful check')?.querySelector('time')).not.toBeNull();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'http://localhost:3000/api/v1/health',
    'http://localhost:3000/api/v1/health/ready',
  ]);
});

test('shows no status before the first response', async () => {
  serve(hang);
  await show();
  expect(overall()).toContain('Checking the system');
  expect(screen.queryByText('Available')).toBeNull();
  expect(screen.queryByText(/ ms$/)).toBeNull();
});

test('is degraded when only the database is unavailable', async () => {
  serve(healthy, notReady);
  await show();
  expect(overall()).toContain('System degraded');
  service('API').getByText('Available');
  service('PostgreSQL').getByText('Unavailable');
  expect(timeOf('Last successful check')?.textContent).toBe('None since this page was opened');
});

test.each<[string, Respond, string]>([
  ['refuses connections', refuse, 'Unreachable'],
  ['answers with another page', () => new Response('<!doctype html>'), 'Unexpected response'],
  ['is another service', () => json({ status: 'ok' }), 'Unexpected response'],
  ['answers with an error', () => json({}, 500), 'Unexpected response'],
])('does not blame the database when the API %s', async (_name, health, label) => {
  const { fetch } = serve(health);
  await show();
  expect(overall()).toContain('System unavailable');
  service('API').getByText(label);
  service('PostgreSQL').getByText('Unknown');
  expect(screen.queryByText(/ ms$/)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('reports a timeout', async () => {
  serve(hang);
  await show();
  await wait(6000);
  service('API').getByText('Timed out');
  service('PostgreSQL').getByText('Unknown');
});

test.each<[string, Respond]>([
  ['fails without the known code', () => json({}, 503)],
  ['is lost', refuse],
])('the database is unknown when its check %s', async (_name, readiness) => {
  serve(healthy, readiness);
  await show();
  expect(overall()).toContain('System degraded');
  service('PostgreSQL').getByText('Unknown');
});

test('a failure replaces the status but keeps the time of the last success', async () => {
  const { server } = serve(healthy);
  await show();
  const success = timeOf('Last successful check')?.textContent;
  server.health = refuse;
  await wait(30_000);
  expect(overall()).toContain('System unavailable');
  expect(screen.queryByText('Connected')).toBeNull();
  expect(timeOf('Last successful check')?.textContent).toBe(success);
  expect(timeOf('Last check')?.textContent).not.toBe(success);

  server.health = healthy;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await wait(10);
  expect(overall()).toContain('System operational');
  expect(timeOf('Last successful check')?.textContent).not.toBe(success);
});

test('checks do not overlap', async () => {
  const { server, fetch } = serve(healthy);
  await show();
  server.health = hang;
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await wait(10);
  const button = screen.getByRole('button', { name: 'Checking…' });
  expect(button.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(button);
  fireEvent.click(button);
  await wait(10);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[2]?.[1]?.signal?.aborted).toBe(false);
});

test('checks every 30 seconds, but not while the page is hidden', async () => {
  const { fetch } = serve(healthy);
  await show();
  expect(fetch).toHaveBeenCalledTimes(2);
  await wait(30_000);
  expect(fetch).toHaveBeenCalledTimes(4);

  act(() => focusManager.setFocused(false));
  await wait(120_000);
  expect(fetch).toHaveBeenCalledTimes(4);

  act(() => focusManager.setFocused(true));
  await wait(10);
  expect(fetch).toHaveBeenCalledTimes(6);
});

test('reports a browser that is offline instead of waiting', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  serve(refuse);
  await show();
  service('API').getByText('Unreachable');
});

test('cancels the request when the page is left', async () => {
  const { fetch } = serve(hang);
  const { unmount } = await show();
  unmount();
  await wait(0);
  expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
});
