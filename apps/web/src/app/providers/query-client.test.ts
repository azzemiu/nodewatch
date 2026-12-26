import { expect, test, vi } from 'vitest';
import { ApiError } from '@/lib/api/api-error';
import { createQueryClient } from './query-client';

async function countAttempts(error: Error): Promise<number> {
  vi.useFakeTimers();
  const queryFn = vi.fn(() => Promise.reject(error));
  const query = createQueryClient().fetchQuery({
    queryKey: ['example'],
    queryFn,
    // fetchQuery does not repeat by default, unlike the queries of components.
    retry: createQueryClient().getDefaultOptions().queries?.retry ?? false,
  });
  const result = expect(query).rejects.toBe(error);
  await vi.runAllTimersAsync();
  await result;
  return queryFn.mock.calls.length;
}

test('queries repeat temporary failures only', async () => {
  expect(await countAttempts(new ApiError('network', ''))).toBe(3);
  expect(await countAttempts(new ApiError('http', '', { status: 401 }))).toBe(1);
  expect(await countAttempts(new ApiError('http', '', { status: 429 }))).toBe(1);
  expect(await countAttempts(new Error('a mistake'))).toBe(1);
});

test('mutations are never repeated', () => {
  expect(createQueryClient().getDefaultOptions().mutations?.retry).toBe(false);
});
