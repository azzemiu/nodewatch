import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { Controller, Get } from '@nestjs/common';
import { permissionsOf } from '@nodewatch/domain';
import type { WorkspaceRole } from '@nodewatch/shared';
import { CurrentWorkspace } from '../../src/modules/workspaces/access/current-workspace.decorator.js';
import { RequirePermission } from '../../src/modules/workspaces/access/require-permission.decorator.js';
import type { WorkspaceAccess } from '../../src/modules/workspaces/access/workspace-access.service.js';
import { WorkspaceEventsService } from '../../src/modules/workspaces/workspace-events.service.js';
import { captureOutput, startApp } from '../support.js';
import {
  access,
  config,
  create,
  db,
  hasCode,
  join,
  list,
  open,
  owners,
  type Person,
  person,
  ROLES,
  running,
  send,
  softDelete,
  startFixtures,
  stopFixtures,
  untilBlocked,
  workspaceOf,
} from '../workspace-fixtures.js';

/** Endpoints that exist only in this test, one for each kind of role. */
@Controller({ path: 'workspaces/:workspaceId/probe', version: '1' })
class ProbeController {
  @Get('view')
  @RequirePermission('workspace:view')
  view(@CurrentWorkspace() { userId, role }: WorkspaceAccess) {
    return { userId, role };
  }
  @Get('tasks')
  @RequirePermission('tasks:write')
  tasks() {
    return {};
  }
  @Get('members')
  @RequirePermission('members:manage')
  members() {
    return {};
  }
  @Get('admins')
  @RequirePermission('admins:manage')
  admins() {
    return {};
  }
}

before(() => startFixtures([ProbeController]));
after(stopFixtures);

describe('creating a workspace', () => {
  test('makes the user its owner and starts the history', async () => {
    const owner = await person();
    const { status, json } = await create(owner, '  Engineering ');
    assert.equal(status, 201);
    const { id, createdAt, updatedAt, ...rest } = json;
    assert.deepEqual(rest, {
      name: 'Engineering',
      role: 'OWNER',
      permissions: permissionsOf('OWNER'),
    });

    const stored = await db.workspace.findUniqueOrThrow({
      where: { id: id as string },
      include: { memberships: true, events: true },
    });
    assert.equal(stored.createdAt.toISOString(), createdAt);
    assert.equal(stored.updatedAt.toISOString(), updatedAt);
    assert.equal(stored.deletedAt, null);
    assert.deepEqual(
      stored.memberships.map(({ userId, role }) => ({ userId, role })),
      [{ userId: owner.id, role: 'OWNER' }],
    );
    const [event, ...others] = stored.events;
    assert.equal(others.length, 0);
    assert.equal(event?.type, 'WORKSPACE_CREATED');
    assert.equal(event.actorId, owner.id);
    assert.equal(event.targetType, 'WORKSPACE');
    assert.equal(event.targetId, id);
    assert.deepEqual(event.metadata, { name: 'Engineering' });
  });

  test('needs a verified email address', async () => {
    const unverified = await person({ verified: false });
    const { status, json } = await create(unverified);
    assert.equal(status, 403);
    assert.equal(json['code'], 'EMAIL_NOT_VERIFIED');
    assert.deepEqual(await list(unverified), []);
  });

  test('rejects invalid names and fields that only the server may set', async () => {
    const owner = await person();
    for (const body of [
      {},
      { name: ' ' },
      { name: 'x'.repeat(61) },
      { name: 'A', role: 'ADMIN' },
      { name: 'A', id: randomUUID() },
    ]) {
      const { status, json } = await send(owner, 'POST', 'workspaces', body);
      assert.equal(status, 400);
      assert.equal(json['code'], 'VALIDATION_ERROR');
    }
    assert.deepEqual(await list(owner), []);
  });

  test('leaves nothing behind when a part of it fails', async (t) => {
    const owner = await person();
    const name = `Rollback ${randomUUID()}`;
    const events = running.app.get(WorkspaceEventsService);
    // Fails in PostgreSQL after the workspace and the membership were inserted.
    t.mock.method(events, 'record', (_: unknown, tx: { $executeRaw: typeof db.$executeRaw }) => {
      return tx.$executeRaw`SELECT 1 / 0`;
    });
    assert.equal((await create(owner, name)).status, 500);
    assert.equal(await db.workspace.count({ where: { name } }), 0);
    assert.equal(await db.membership.count({ where: { userId: owner.id } }), 0);
    t.mock.restoreAll();
    assert.equal((await create(owner, name)).status, 201);
  });

  test('works for simultaneous requests', async () => {
    const owner = await person();
    const results = await Promise.all(Array.from({ length: 12 }, () => create(owner, 'Same')));
    assert.deepEqual(new Set(results.map(({ status }) => status)), new Set([201]));
    const ids = results.map(({ json }) => json['id'] as string);
    assert.equal(new Set(ids).size, 12);
    const where = { workspaceId: { in: ids } };
    assert.equal(await db.membership.count({ where: { ...where, role: 'OWNER' } }), 12);
    assert.equal(await db.workspaceEvent.count({ where }), 12);
    // Equal names are ordered by the ID, so the order never changes.
    assert.deepEqual(
      (await list(owner)).map(({ id }) => id),
      [...ids].sort(),
    );
  });

  test('is limited for each account', async () => {
    const { app, baseUrl } = await startApp(config({ WORKSPACE_LIMIT_PER_USER: '2' }));
    try {
      const url = `${baseUrl}/api/v1/auth`;
      const [first, second] = [await person({ url }), await person({ url })];
      const statuses: number[] = [];
      for (let i = 0; i < 3; i++) statuses.push((await create(first)).status);
      assert.deepEqual(statuses, [201, 201, 429]);
      assert.equal((await create(second)).status, 201);
    } finally {
      await app.close();
    }
  });
});

describe('listing workspaces', () => {
  test('returns the own active ones with the role in each', async () => {
    const [user, other] = [await person(), await person()];
    assert.deepEqual(await list(user), []);
    const own = await workspaceOf(user, 'Beta');
    const shared = await workspaceOf(other, 'Alpha');
    await join(shared, user, 'VIEWER');
    await workspaceOf(other, 'Foreign');
    await softDelete(await workspaceOf(user, 'Deleted'));

    const result = await list(user);
    assert.deepEqual(
      result.map(({ createdAt, updatedAt, ...rest }) => {
        assert.equal(typeof createdAt, 'string');
        assert.equal(typeof updatedAt, 'string');
        return rest;
      }),
      [
        { id: shared, name: 'Alpha', role: 'VIEWER', permissions: ['workspace:view'] },
        { id: own, name: 'Beta', role: 'OWNER', permissions: permissionsOf('OWNER') },
      ],
    );
  });
});

describe('access to a workspace', () => {
  test('depends on the role in this workspace', async () => {
    const people = await Promise.all(ROLES.map(() => person()));
    const [owner] = people as [Person];
    const workspace = await workspaceOf(owner);
    for (const [index, member] of people.entries()) {
      const role = ROLES[index] as WorkspaceRole;
      if (role !== 'OWNER') await join(workspace, member, role);
      const { status, json } = await open(member, workspace);
      assert.equal(status, 200);
      assert.deepEqual(Object.keys(json).sort(), [
        'createdAt',
        'id',
        'name',
        'permissions',
        'role',
        'updatedAt',
      ]);
      assert.equal(json['role'], role);
      assert.deepEqual(json['permissions'], permissionsOf(role));

      const probe = (path: string) => send(member, 'GET', `workspaces/${workspace}/probe/${path}`);
      assert.deepEqual((await probe('view')).json, { userId: member.id, role });
      const statuses = [];
      for (const path of ['tasks', 'members', 'admins']) statuses.push((await probe(path)).status);
      const expected = {
        OWNER: [200, 200, 200],
        ADMIN: [200, 200, 403],
        MEMBER: [200, 403, 403],
        VIEWER: [403, 403, 403],
      };
      assert.deepEqual(statuses, expected[role], role);
      if (role === 'VIEWER') {
        assert.equal((await probe('tasks')).json['code'], 'PERMISSION_DENIED');
      }
    }
  });

  test('is refused in the same way for foreign, unknown, deleted and invalid workspaces', async () => {
    const [user, other] = [await person(), await person()];
    // Being an owner elsewhere does not help.
    const deleted = await workspaceOf(user);
    await softDelete(deleted);
    await workspaceOf(user);
    const foreign = await workspaceOf(other, 'Secret name');
    const answers = [];
    for (const id of [foreign, deleted, randomUUID(), 'invalid', `${foreign}'--`, '%00']) {
      for (const path of [id, `${id}/probe/admins`]) {
        const { status, json, text } = await open(user, path);
        assert.equal(status, 404, path);
        assert.ok(!text.includes('Secret name'));
        answers.push(`${String(json['code'])} ${String(json['message'])}`);
      }
    }
    assert.equal(new Set(answers).size, 1);
    assert.match(answers[0] ?? '', /^WORKSPACE_NOT_FOUND /);
  });

  test('ignores roles and workspaces that the client names elsewhere', async () => {
    const [user, other] = [await person(), await person()];
    const own = await workspaceOf(user);
    const foreign = await workspaceOf(other);
    await join(foreign, user, 'VIEWER');
    const query = `?role=OWNER&workspaceId=${own}`;
    const headers = { 'X-Workspace-Id': own, 'X-Role': 'OWNER' };
    const path = `../workspaces/${foreign}/probe/admins${query}`;
    assert.equal((await user.client.send('GET', path, undefined, headers)).status, 403);
  });

  test('changes with the next request, although the access token stays the same', async () => {
    const [owner, member] = [await person(), await person()];
    const workspace = await workspaceOf(owner);
    await join(workspace, member, 'ADMIN');
    const key = { workspaceId_userId: { workspaceId: workspace, userId: member.id } };
    const status = async (path: string) =>
      (await send(member, 'GET', `workspaces/${workspace}/probe/${path}`)).status;
    assert.equal(await status('members'), 200);
    await db.membership.update({ where: key, data: { role: 'VIEWER' } });
    assert.equal(await status('members'), 403);
    assert.equal(await status('view'), 200);
    await softDelete(workspace);
    assert.equal(await status('view'), 404);
    assert.equal((await open(owner, workspace)).status, 404);
    assert.equal((await list(owner)).length, 0);
    await softDelete(workspace, null);
    assert.equal(await status('view'), 200);
    await db.membership.delete({ where: key });
    assert.equal(await status('view'), 404);
    assert.deepEqual(await list(member), []);
  });

  test('ends with the session', async () => {
    const owner = await person();
    const workspace = await workspaceOf(owner);
    assert.equal((await owner.client.send('POST', 'logout-all')).status, 204);
    assert.equal((await open(owner, workspace)).status, 401);
  });
});

describe('changes that need a lock', () => {
  async function prepare() {
    const [owner, admin] = [await person(), await person()];
    const workspaceId = await workspaceOf(owner);
    await join(workspaceId, admin, 'ADMIN');
    return { owner, admin, workspaceId };
  }

  const losses = [
    ['demotion', 'PERMISSION_DENIED'],
    ['removal', 'WORKSPACE_NOT_FOUND'],
    ['deletion', 'WORKSPACE_NOT_FOUND'],
  ] as const;
  test('see a role that was lost while they waited', async () => {
    for (const [kind, code] of losses) {
      const { owner, admin, workspaceId } = await prepare();
      // The guard of the second request would have allowed it.
      await access.require(workspaceId, admin.id, 'members:manage');
      let second: Promise<unknown> | undefined;
      let ran = false;
      await access.withLock({ workspaceId, userId: owner.id }, 'admins:manage', async (tx) => {
        const key = { workspaceId_userId: { workspaceId, userId: admin.id } };
        if (kind === 'demotion') {
          await tx.membership.update({ where: key, data: { role: 'VIEWER' } });
        } else if (kind === 'removal') {
          await tx.membership.delete({ where: key });
        } else {
          await tx.workspace.update({
            where: { id: workspaceId },
            data: { deletedAt: new Date() },
          });
        }
        second = access.withLock({ workspaceId, userId: admin.id }, 'members:manage', () => {
          ran = true;
          return Promise.resolve();
        });
        // Without a handler, a rejection would end the process before the assertion below.
        second.catch(() => undefined);
        await untilBlocked(1);
      });
      await assert.rejects(second as Promise<unknown>, hasCode(code), kind);
      assert.equal(ran, false, kind);
    }
  });

  test('let only one of several simultaneous transfers succeed', async () => {
    for (let round = 0; round < 10; round++) {
      const { owner, admin, workspaceId } = await prepare();
      const third = await person();
      await join(workspaceId, third, 'ADMIN');
      const transfer = (to: Person) =>
        access.withLock({ workspaceId, userId: owner.id }, 'ownership:transfer', async (tx) => {
          const set = (userId: string, role: WorkspaceRole) =>
            tx.membership.update({
              where: { workspaceId_userId: { workspaceId, userId } },
              data: { role },
            });
          await set(owner.id, 'ADMIN');
          await set(to.id, 'OWNER');
          return to.id;
        });
      const results = await Promise.allSettled([transfer(admin), transfer(third)]);
      const winners = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      const failure = results.find((r) => r.status === 'rejected');
      assert.equal(winners.length, 1);
      assert.ok(hasCode('PERMISSION_DENIED')(failure?.reason));
      assert.deepEqual(await owners(workspaceId), [{ userId: winners[0] }]);
    }
  });

  test('roll back when the work fails, and do not block other workspaces', async () => {
    const [first, second] = [await prepare(), await prepare()];
    const lock = { workspaceId: first.workspaceId, userId: first.owner.id };
    await assert.rejects(
      access.withLock(lock, 'workspace:manage', async (tx) => {
        await tx.workspace.update({ where: { id: lock.workspaceId }, data: { name: 'Changed' } });
        const other = { workspaceId: second.workspaceId, userId: second.owner.id };
        await access.withLock(other, 'workspace:manage', async () => {});
        // Reading and working in the same workspace continue as well.
        assert.equal((await open(first.admin, first.workspaceId)).json['name'], 'Engineering');
        await db.asset.create({
          data: { workspaceId: first.workspaceId, name: 'Server', kind: 'SERVER' },
        });
        throw new Error('stop');
      }),
      /stop/,
    );
    assert.equal((await open(first.owner, first.workspaceId)).json['name'], 'Engineering');
  });
});

test('logs name workspaces and accounts by ID only', async (t) => {
  const { app, baseUrl } = await startApp(config({ LOG_LEVEL: 'verbose' }));
  const lines = captureOutput(t);
  try {
    const owner = await person({ url: `${baseUrl}/api/v1/auth` });
    const name = `Private ${randomUUID()}`;
    const id = await workspaceOf(owner, name);
    await open(owner, id);
    const output = lines.join('');
    assert.match(output, /Workspace created/);
    for (const secret of [name, owner.client.email, owner.client.accessToken]) {
      assert.ok(!output.includes(secret));
    }
  } finally {
    await app.close();
  }
});
