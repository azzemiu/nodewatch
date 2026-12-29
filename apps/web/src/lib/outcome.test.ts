import { expect, test, vi } from 'vitest';
import { ApiError } from './api/api-error';
import { UnknownOutcomeError, withKnownOutcome } from './outcome';

const rejected = new ApiError('http', 'Rejected', { status: 409, code: 'ALREADY_MEMBER' });
const lost = new ApiError('network', 'Lost');

test('a rejection is certain, and nothing is asked', async () => {
  const check = vi.fn();
  await expect(withKnownOutcome(() => Promise.reject(rejected), check)).rejects.toBe(rejected);
  expect(check).not.toHaveBeenCalled();
});

test('a lost answer is looked up once, and the change is not sent again', async () => {
  const change = vi.fn(() => Promise.reject(lost));
  await expect(withKnownOutcome<string>(change, () => Promise.resolve('done'))).resolves.toBe(
    'done',
  );
  expect(change).toHaveBeenCalledTimes(1);
});

test('what remains unknown says whether somebody looked', async () => {
  const attempt = (check: () => Promise<undefined>) =>
    withKnownOutcome(() => Promise.reject(lost), check).catch((error: unknown) => error);
  const missing = await attempt(() => Promise.resolve(undefined));
  expect(missing).toBeInstanceOf(UnknownOutcomeError);
  expect(missing).toMatchObject({ wasChecked: true });
  expect(await attempt(() => Promise.reject(lost))).toMatchObject({ wasChecked: false });
});
