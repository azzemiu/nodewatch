import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceRole } from '@nodewatch/shared';
import { canManageRole } from './member-rules.js';

const ROLES: readonly WorkspaceRole[] = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];

test('who may manage whom', () => {
  const expected: Record<WorkspaceRole, WorkspaceRole[]> = {
    OWNER: ['ADMIN', 'MEMBER', 'VIEWER'],
    ADMIN: ['MEMBER', 'VIEWER'],
    MEMBER: [],
    VIEWER: [],
  };
  for (const actor of ROLES) {
    assert.deepEqual(
      ROLES.filter((role) => canManageRole(actor, role)),
      expected[actor],
      actor,
    );
  }
});
