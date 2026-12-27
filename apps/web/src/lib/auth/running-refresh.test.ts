import { beforeEach, expect, test, vi } from 'vitest';
import { ApiError } from '@/lib/api/api-error';
import { afterRunningRefresh } from './running-refresh';

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-01-01T12:00:00Z') });
});

/** A page that closes before the answer arrives. Its lock ends, but its request does not. */
const closeDuringRefresh = () => void afterRunningRefresh(() => new Promise(() => {}));
const failWith = (error: unknown) => () => Promise.reject(error as Error);

test('a refresh waits for the one of a page that has closed, but not forever', async () => {
  closeDuringRefresh();
  await vi.advanceTimersByTimeAsync(500);
  const refresh = vi.fn(() => Promise.resolve('new'));
  const result = afterRunningRefresh(refresh);
  await vi.advanceTimersByTimeAsync(2_400);
  expect(refresh).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(100);
  expect(await result).toBe('new');
});

test('after an answer, nobody waits and nothing is stored', async () => {
  const refresh = vi.fn(() => Promise.resolve('new'));
  await afterRunningRefresh(refresh);
  const rejected = new ApiError('http', 'rejected', { status: 401 });
  await expect(afterRunningRefresh(failWith(rejected))).rejects.toBe(rejected);
  await afterRunningRefresh(refresh);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(localStorage).toHaveLength(0);
});

test('without an answer, only the page that knows about it goes on at once', async () => {
  const lost = new ApiError('network', 'lost');
  await expect(afterRunningRefresh(failWith(lost))).rejects.toBe(lost);
  // The next page would find this.
  expect(localStorage).toHaveLength(1);
  await expect(afterRunningRefresh(() => Promise.resolve('new'))).resolves.toBe('new');
});

test('old times, a changed clock and a blocked storage cause no waiting', async () => {
  const refresh = vi.fn(() => Promise.resolve('new'));
  closeDuringRefresh();
  vi.setSystemTime(Date.now() + 3_000);
  await afterRunningRefresh(refresh);
  closeDuringRefresh();
  vi.setSystemTime(Date.now() - 60_000);
  await afterRunningRefresh(refresh);
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, clear: () => {} });
  await afterRunningRefresh(refresh);
  expect(refresh).toHaveBeenCalledTimes(3);
  vi.unstubAllGlobals();
});
