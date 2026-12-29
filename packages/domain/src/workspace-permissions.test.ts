import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspacePermission, WorkspaceRole } from '@nodewatch/shared';
import { hasPermission, permissionsOf } from './workspace-permissions.js';

const ROLES: readonly WorkspaceRole[] = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];

/** The approved matrix from docs/workspaces.md, written out and not derived from the code. */
const MATRIX: Record<WorkspacePermission, [boolean, boolean, boolean, boolean]> = {
  'workspace:view': [true, true, true, true],
  'workspace:manage': [true, true, false, false],
  'workspace:delete': [true, false, false, false],
  'ownership:transfer': [true, false, false, false],
  'members:view-emails': [true, true, false, false],
  'members:manage': [true, true, false, false],
  'admins:manage': [true, false, false, false],
  'assets:view-details': [true, true, true, false],
  'assets:manage': [true, true, false, false],
  'monitors:manage': [true, true, false, false],
  'incidents:respond': [true, true, true, false],
  'tasks:write': [true, true, true, false],
  'comments:write': [true, true, true, false],
  'comments:moderate': [true, true, false, false],
  'work:receive': [true, true, true, false],
};

for (const [index, role] of ROLES.entries()) {
  test(`the permissions of ${role} match the approved matrix`, () => {
    const expected = Object.entries(MATRIX).filter(([, allowed]) => allowed[index]);
    assert.deepEqual(permissionsOf(role).sort(), expected.map(([name]) => name).sort());
    for (const [name, allowed] of Object.entries(MATRIX)) {
      assert.equal(hasPermission(role, name as WorkspacePermission), allowed[index], name);
    }
  });
}

test('an unknown permission is forbidden, and results cannot change the rules', () => {
  assert.equal(hasPermission('OWNER', 'workspace:anything' as WorkspacePermission), false);
  permissionsOf('VIEWER').push('workspace:delete');
  assert.equal(hasPermission('VIEWER', 'workspace:delete'), false);
});
