import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  invitationStatus,
  isRecentConfirmation,
  needsFreshConfirmation,
  rolesNotOfferedBy,
} from './invitations.js';

const now = new Date('2026-01-10T12:00:00Z');
const later = new Date(now.getTime() + 1);
const open = { expiresAt: later, acceptedAt: null, declinedAt: null, revokedAt: null };

test('the status follows from the times', () => {
  assert.equal(invitationStatus(open, now), 'PENDING');
  assert.equal(invitationStatus({ ...open, expiresAt: now }, now), 'EXPIRED');
  // An outcome stays after the invitation would have expired.
  const over = { ...open, expiresAt: new Date(0) };
  assert.equal(invitationStatus({ ...over, acceptedAt: now }, now), 'ACCEPTED');
  assert.equal(invitationStatus({ ...over, declinedAt: now }, now), 'DECLINED');
  assert.equal(invitationStatus({ ...over, revokedAt: now }, now), 'REVOKED');
});

test('roles that a person can no longer offer', () => {
  assert.deepEqual(rolesNotOfferedBy('OWNER'), []);
  assert.deepEqual(rolesNotOfferedBy('ADMIN'), ['ADMIN']);
  for (const role of ['MEMBER', 'VIEWER', undefined] as const) {
    assert.deepEqual(rolesNotOfferedBy(role), ['ADMIN', 'MEMBER', 'VIEWER']);
  }
});

test('a confirmation is recent until the last moment of the period', () => {
  const limit = new Date('2025-10-12T12:00:00Z');
  assert.equal(isRecentConfirmation(limit, 90, now), false);
  assert.equal(isRecentConfirmation(new Date(limit.getTime() + 1), 90, now), true);
});

test('only admins need a confirmation that is newer than the invitation', () => {
  const before = new Date(now.getTime() - 1);
  for (const role of ['MEMBER', 'VIEWER'] as const) {
    assert.equal(needsFreshConfirmation({ role, issuedAt: now }, before), false);
  }
  const admin = { role: 'ADMIN', issuedAt: now } as const;
  assert.equal(needsFreshConfirmation(admin, before), true);
  assert.equal(needsFreshConfirmation(admin, now), true);
  assert.equal(needsFreshConfirmation(admin, later), false);
});
