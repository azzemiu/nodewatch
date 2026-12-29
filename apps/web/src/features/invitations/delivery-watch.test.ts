import type { InvitationDelivery, InvitationResponse } from '@nodewatch/shared';
import { expect, test } from 'vitest';
import { createDeliveryWatch } from './delivery-watch';

const invitation = (
  delivery: InvitationDelivery,
  lastSentAt = '2026-01-01T12:00:00.000Z',
): InvitationResponse => ({
  id: 'one',
  email: 'new@example.com',
  role: 'MEMBER',
  status: 'PENDING',
  delivery,
  invitedBy: { userId: 'alex', firstName: 'Alex', lastName: 'Morgan' },
  createdAt: lastSentAt,
  lastSentAt,
  expiresAt: lastSentAt,
  resendAvailableAt: lastSentAt,
});

test.each(['SENT', 'FAILED', 'UNKNOWN'] as const)('nobody waits for an email that is %s', (one) => {
  expect(createDeliveryWatch()('open', [invitation(one)], 1)).toBe(false);
});

test('the pauses grow, and end after a minute', () => {
  const next = createDeliveryWatch();
  const pauses = Array.from({ length: 8 }, (_, index) =>
    next('open', [invitation('PENDING')], index + 1),
  );
  expect(pauses).toEqual([1_000, 2_000, 4_000, 8_000, 15_000, 30_000, false, false]);
});

test('another email starts again, and an answer in between ends it', () => {
  const next = createDeliveryWatch();
  for (let updates = 1; updates < 9; updates++) next('open', [invitation('PENDING')], updates);
  expect(next('open', [invitation('SENDING', '2026-01-02T12:00:00.000Z')], 9)).toBe(1_000);
  expect(next('open', [invitation('SENT', '2026-01-02T12:00:00.000Z')], 10)).toBe(false);
});

test('another list counts from its own beginning, whether it has more or fewer answers', () => {
  const next = createDeliveryWatch();
  const items = [invitation('PENDING')];
  for (let updates = 20; updates < 23; updates++) next('open', items, updates);
  expect(next('all', items, 1)).toBe(1_000);
  expect(next('all', items, 2)).toBe(2_000);
  expect(next('open', items, 23)).toBe(1_000);
});
