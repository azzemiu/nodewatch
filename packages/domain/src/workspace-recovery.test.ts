import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isRestorable, restorableUntil } from './workspace-recovery.js';

test('a workspace can be restored for exactly 30 days', () => {
  // Includes a change to daylight saving time in Europe, which must not matter.
  const deletedAt = new Date('2026-03-15T12:00:00.000Z');
  assert.equal(restorableUntil(deletedAt).toISOString(), '2026-04-14T12:00:00.000Z');
  assert.equal(isRestorable(deletedAt, deletedAt), true);
  assert.equal(isRestorable(deletedAt, new Date('2026-04-14T11:59:59.999Z')), true);
  assert.equal(isRestorable(deletedAt, new Date('2026-04-14T12:00:00.000Z')), false);
});
