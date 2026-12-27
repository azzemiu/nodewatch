import { afterEach, expect, test, vi } from 'vitest';
import { forgetStateOfRepeatedAddress } from './repeated-address';

afterEach(() => window.history.replaceState(null, '', '/'));

test.each([
  ['navigate', null],
  ['reload', { usr: { acceptedAt: 1 } }],
  ['back_forward', { usr: { acceptedAt: 1 } }],
])('after "%s", the state is %j', (type, expected) => {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type } as never]);
  window.history.replaceState({ usr: { acceptedAt: 1 } }, '', '/forgot-password?returnTo=%2Fapp');
  forgetStateOfRepeatedAddress();
  expect(window.history.state).toEqual(expected);
  expect(window.location.search).toBe('?returnTo=%2Fapp');
});
