import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { WorkspaceEventsService } from '../../src/modules/workspaces/workspace-events.service.js';
import { PASSWORD } from '../client.js';
import { captureOutput, startApp } from '../support.js';
import {
  config,
  db,
  join,
  list,
  open,
  type Person,
  person,
  ROLES,
  running,
  send,
  softDelete,
  startFixtures,
  stopFixtures,
  workspaceOf,
} from '../workspace-fixtures.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NAME = 'Engineering';

before(() => startFixtures());
after(stopFixtures);

const rename = (actor: Person, workspace: string, name: unknown) =>
  send(actor, 'PATCH', `workspaces/${workspace}`, { name });
const remove = (actor: Person, workspace: string, change = {}) =>
  send(actor, 'POST', `workspaces/${workspace}/delete`, {
    workspaceName: NAME,
    currentPassword: PASSWORD,
    ...change,
  });
const restore = (actor: Person, workspace: string, currentPassword = PASSWORD) =>
  send(actor, 'POST', `deleted-workspaces/${workspace}/restore`, { currentPassword });
const deletedOf = async (actor: Person) => {
  const { status, json } = await send(actor, 'GET', 'deleted-workspaces');
  assert.equal(status, 200);
  return json as unknown as Record<string, string>[];
};
const eventTypes = async (workspaceId: string) =>
  (await db.workspaceEvent.findMany({ where: { workspaceId }, orderBy: { createdAt: 'asc' } })).map(
    ({ type }) => type,
  );

async function team() {
  const people = (await Promise.all(ROLES.map(() => person()))) as [Person, Person, Person, Person];
  const workspace = await workspaceOf(people[0], NAME);
  for (const [index, role] of ROLES.entries()) {
    if (role !== 'OWNER') await join(workspace, people[index] as Person, role);
  }
  return { workspace, people, owner: people[0], admin: people[1] };
}

describe('renaming', () => {
  test('is possible for owners and admins', async () => {
    const { workspace, people } = await team();
    for (const [index, actor] of people.entries()) {
      const before = (await open(actor, workspace)).json;
      const { status, json } = await rename(actor, workspace, `  Name ${index} `);
      if (index < 2) {
        assert.equal(status, 200);
        assert.equal(json['name'], `Name ${index}`);
        assert.equal(json['role'], ROLES[index]);
        assert.equal(json['createdAt'], before['createdAt']);
        assert.ok(String(json['updatedAt']) > String(before['updatedAt']));
        assert.deepEqual((await open(actor, workspace)).json, json);
      } else {
        assert.equal(status, 403);
        assert.equal(json['code'], 'PERMISSION_DENIED');
      }
    }
    const events = await db.workspaceEvent.findMany({
      where: { workspaceId: workspace, type: 'WORKSPACE_UPDATED' },
      orderBy: { createdAt: 'asc' },
    });
    assert.deepEqual(
      events.map(({ actorId, metadata }) => ({ actorId, metadata })),
      [
        { actorId: people[0].id, metadata: { previousName: NAME, name: 'Name 0' } },
        { actorId: people[1].id, metadata: { previousName: 'Name 0', name: 'Name 1' } },
      ],
    );
  });

  test('follows the rules of new names and records only real changes', async () => {
    const { workspace, owner } = await team();
    for (const name of ['', ' ', 'x'.repeat(61), 'A\nB', 7, undefined]) {
      const { status, json } = await rename(owner, workspace, name);
      assert.equal(status, 400);
      assert.equal(json['code'], 'VALIDATION_ERROR');
    }
    const extra = { name: 'A', deletedAt: null };
    assert.equal((await send(owner, 'PATCH', `workspaces/${workspace}`, extra)).status, 400);
    const before = (await open(owner, workspace)).json;
    assert.deepEqual((await rename(owner, workspace, ` ${NAME} `)).json, before);
    assert.deepEqual(await eventTypes(workspace), ['WORKSPACE_CREATED']);
  });
});

describe('deleting', () => {
  test('ends the access of everybody at once and keeps the data', async () => {
    const { workspace, people, owner } = await team();
    await db.task.create({
      data: { workspaceId: workspace, title: 'Task', assigneeId: owner.id },
    });
    const { status, json } = await remove(owner, workspace);
    assert.equal(status, 200);
    const { deletedAt, restorableUntil, ...rest } = json as Record<string, string>;
    assert.deepEqual(rest, { id: workspace, name: NAME });
    assert.ok(deletedAt && restorableUntil);
    assert.ok(deletedAt.endsWith('Z') && restorableUntil.endsWith('Z'));
    assert.equal(Date.parse(restorableUntil) - Date.parse(deletedAt), 30 * DAY_MS);

    for (const actor of people) {
      assert.deepEqual(await list(actor), []);
      for (const [method, path, body] of [
        ['GET', '', undefined],
        ['PATCH', '', { name: 'New' }],
        ['POST', '/delete', { workspaceName: NAME, currentPassword: PASSWORD }],
        ['POST', '/leave', undefined],
        [
          'POST',
          '/transfer',
          { userId: people[1].id, workspaceName: NAME, currentPassword: PASSWORD },
        ],
        ['GET', '/members', undefined],
        ['GET', `/members/${owner.id}`, undefined],
        ['PATCH', `/members/${people[2].id}`, { role: 'VIEWER' }],
        ['DELETE', `/members/${people[2].id}`, undefined],
      ] as const) {
        const answer = await send(actor, method, `workspaces/${workspace}${path}`, body);
        assert.equal(answer.status, 404, `${method} ${path}`);
        assert.equal(answer.json['code'], 'WORKSPACE_NOT_FOUND');
      }
    }
    assert.equal(await db.membership.count({ where: { workspaceId: workspace } }), 4);
    assert.equal(await db.task.count({ where: { assigneeId: owner.id } }), 1);
    assert.deepEqual(await eventTypes(workspace), ['WORKSPACE_CREATED', 'WORKSPACE_DELETED']);
  });

  test('needs the owner, the password and the name', async () => {
    const { workspace, people, owner } = await team();
    for (const actor of people.slice(1)) {
      const { status, json } = await remove(actor, workspace);
      assert.equal(status, 403);
      assert.equal(json['code'], 'PERMISSION_DENIED');
    }
    assert.equal((await remove(await person(), workspace)).status, 404);
    for (const [change, code] of [
      [{ currentPassword: 'wrong' }, 'INVALID_CURRENT_PASSWORD'],
      [{ currentPassword: '' }, 'VALIDATION_ERROR'],
      [{ workspaceName: 'Other' }, 'CONFIRMATION_MISMATCH'],
      [{ workspaceName: undefined }, 'VALIDATION_ERROR'],
    ] as const) {
      const { status, json } = await remove(owner, workspace, change);
      assert.equal(status, 400);
      assert.equal(json['code'], code);
    }
    assert.equal((await open(owner, workspace)).status, 200);
    assert.deepEqual(await eventTypes(workspace), ['WORKSPACE_CREATED']);
  });
});

describe('restoring', () => {
  test('brings back the workspace with all roles', async () => {
    const { workspace, people, owner } = await team();
    const deleted = (await remove(owner, workspace)).json;
    assert.deepEqual(await deletedOf(owner), [deleted]);
    const { status, json } = await restore(owner, workspace);
    assert.equal(status, 200);
    assert.equal(json['role'], 'OWNER');
    assert.deepEqual(await deletedOf(owner), []);
    for (const [index, actor] of people.entries()) {
      assert.equal((await open(actor, workspace)).json['role'], ROLES[index]);
    }
    const event = await db.workspaceEvent.findFirstOrThrow({
      where: { workspaceId: workspace, type: 'WORKSPACE_RESTORED' },
    });
    assert.equal(event.actorId, owner.id);
    assert.deepEqual(event.metadata, { deletedAt: deleted['deletedAt'] });
    // It is active again, so there is nothing to restore.
    assert.equal((await restore(owner, workspace)).status, 404);
  });

  test('is possible for the owner only, and nobody else learns about it', async () => {
    const { workspace, people, owner } = await team();
    const active = await workspaceOf(owner);
    await remove(owner, workspace);
    const answers = [];
    for (const actor of [...people.slice(1), await person()]) {
      assert.deepEqual(await deletedOf(actor), []);
      answers.push(await restore(actor, workspace));
    }
    for (const id of [active, randomUUID(), 'invalid']) answers.push(await restore(owner, id));
    for (const { status, json } of answers) {
      assert.equal(status, 404);
      assert.equal(json['code'], 'WORKSPACE_NOT_FOUND');
    }
    assert.equal((await open(owner, workspace)).status, 404);
    const url = `${running.baseUrl}/api/v1/deleted-workspaces`;
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(`${url}/${workspace}/restore`, { method: 'POST' })).status, 401);
  });

  test('needs the password', async () => {
    const { workspace, owner, people } = await team();
    await remove(owner, workspace);
    const wrong = await restore(owner, workspace, 'wrong');
    assert.equal(wrong.status, 400);
    assert.equal(wrong.json['code'], 'INVALID_CURRENT_PASSWORD');
    const missing = await send(owner, 'POST', `deleted-workspaces/${workspace}/restore`);
    assert.equal(missing.status, 400);
    assert.equal(missing.json['code'], 'VALIDATION_ERROR');
    // Others get the same answer with and without their password.
    assert.equal((await restore(people[1], workspace, 'wrong')).status, 404);
    assert.deepEqual(await eventTypes(workspace), ['WORKSPACE_CREATED', 'WORKSPACE_DELETED']);
  });

  test('belongs to the new owner after a transfer', async () => {
    const { workspace, owner, admin } = await team();
    const body = { userId: admin.id, workspaceName: NAME, currentPassword: PASSWORD };
    assert.equal((await send(owner, 'POST', `workspaces/${workspace}/transfer`, body)).status, 200);
    assert.equal((await remove(admin, workspace)).status, 200);
    assert.deepEqual(await deletedOf(owner), []);
    assert.equal((await restore(owner, workspace)).status, 404);
    assert.equal((await restore(admin, workspace)).status, 200);
  });

  test('ends after 30 days', async () => {
    const owner = await person();
    const [late, early] = [await workspaceOf(owner, 'Late'), await workspaceOf(owner, 'Early')];
    await softDelete(late, new Date(Date.now() - 30 * DAY_MS));
    await softDelete(early, new Date(Date.now() - 30 * DAY_MS + 60_000));
    assert.deepEqual(
      (await deletedOf(owner)).map(({ id }) => id),
      [early],
    );
    const { status, json } = await restore(owner, late);
    assert.equal(status, 409);
    assert.equal(json['code'], 'RECOVERY_PERIOD_OVER');
    assert.deepEqual(await eventTypes(late), ['WORKSPACE_CREATED']);
    assert.equal((await restore(owner, early)).status, 200);
  });
});

test('a change without its event is rolled back completely', async (t) => {
  const { workspace, owner } = await team();
  const other = await workspaceOf(owner, 'Deleted');
  await remove(owner, other, { workspaceName: 'Deleted' });
  t.mock.method(
    running.app.get(WorkspaceEventsService),
    'record',
    (_: unknown, tx: { $executeRaw: typeof db.$executeRaw }) => tx.$executeRaw`SELECT 1 / 0`,
  );
  assert.equal((await rename(owner, workspace, 'New')).status, 500);
  assert.equal((await remove(owner, workspace)).status, 500);
  assert.equal((await restore(owner, other)).status, 500);
  t.mock.restoreAll();
  assert.equal((await open(owner, workspace)).json['name'], NAME);
  assert.deepEqual(
    (await deletedOf(owner)).map(({ id }) => id),
    [other],
  );
});

describe('simultaneous requests', () => {
  /** Deletions and restorations have to alternate, whatever the order of the requests was. */
  async function assertAlternating(workspace: string): Promise<void> {
    const types = (await eventTypes(workspace)).slice(1);
    for (const [index, type] of types.entries()) {
      assert.equal(type, index % 2 === 0 ? 'WORKSPACE_DELETED' : 'WORKSPACE_RESTORED');
    }
    const { deletedAt } = await db.workspace.findUniqueOrThrow({ where: { id: workspace } });
    assert.equal(deletedAt !== null, types.length % 2 === 1);
  }

  test('to delete or to restore succeed once', async () => {
    const { workspace, owner } = await team();
    const count = (answers: { status: number }[]) =>
      answers.map(({ status }) => status).sort((a, b) => a - b);
    assert.deepEqual(
      count(await Promise.all([1, 2, 3].map(() => remove(owner, workspace)))),
      [200, 404, 404],
    );
    assert.deepEqual(
      count(await Promise.all([1, 2, 3].map(() => restore(owner, workspace)))),
      [200, 404, 404],
    );
    await assertAlternating(workspace);
  });

  test('to delete and to restore always leave a state that the history explains', async () => {
    const { app, baseUrl } = await startApp(config({ AUTH_REAUTHENTICATION_LIMIT: '1000' }));
    try {
      const owner = await person({ url: `${baseUrl}/api/v1/auth` });
      const workspace = await workspaceOf(owner, NAME);
      for (let round = 0; round < 12; round++) {
        const answers = await Promise.all([
          remove(owner, workspace),
          restore(owner, workspace),
          remove(owner, workspace),
          restore(owner, workspace),
        ]);
        for (const { status, text } of answers) assert.ok([200, 404].includes(status), text);
        await assertAlternating(workspace);
      }
    } finally {
      await app.close();
    }
  });

  test('to change members and to delete never change a deleted workspace', async () => {
    for (let round = 0; round < 6; round++) {
      const { workspace, people, owner, admin } = await team();
      const [deleted, ...changes] = await Promise.all([
        remove(owner, workspace),
        rename(admin, workspace, 'New'),
        send(admin, 'DELETE', `workspaces/${workspace}/members/${people[3].id}`),
        send(people[2], 'POST', `workspaces/${workspace}/leave`),
      ]);
      // A rename that came first makes the confirmation wrong.
      assert.ok(deleted.status === 200 || deleted.json['code'] === 'CONFIRMATION_MISMATCH');
      for (const { status, text } of changes) assert.ok(status < 300 || status === 404, text);
      const types = await eventTypes(workspace);
      if (deleted.status === 200) assert.equal(types.at(-1), 'WORKSPACE_DELETED');
      else assert.ok(!types.includes('WORKSPACE_DELETED'));
    }
  });
});

test('neither passwords, names nor addresses reach the logs or the history', async (t) => {
  const { app, baseUrl } = await startApp(config({ LOG_LEVEL: 'verbose' }));
  const lines = captureOutput(t);
  try {
    const url = `${baseUrl}/api/v1/auth`;
    const [owner, next] = [await person({ url }), await person({ url })];
    const workspaceName = `Private ${randomUUID()}`;
    const workspace = await workspaceOf(owner, workspaceName);
    await join(workspace, next, 'MEMBER');
    await send(owner, 'GET', `workspaces/${workspace}/members?search=${owner.client.email}`);
    await remove(owner, workspace, { workspaceName, currentPassword: 'wrong-password' });
    const body = { userId: next.id, workspaceName, currentPassword: PASSWORD };
    assert.equal((await send(owner, 'POST', `workspaces/${workspace}/transfer`, body)).status, 200);
    assert.equal((await remove(next, workspace, { workspaceName })).status, 200);
    assert.equal((await restore(next, workspace)).status, 200);

    const output = lines.join('');
    for (const message of ['ownership transferred', 'Workspace deleted', 'Workspace restored']) {
      assert.ok(output.includes(message), message);
    }
    const history = JSON.stringify(
      await db.workspaceEvent.findMany({ where: { workspaceId: workspace } }),
    );
    for (const secret of [
      PASSWORD,
      'wrong-password',
      owner.client.email,
      next.client.email,
      owner.client.accessToken,
    ]) {
      assert.ok(!output.includes(secret));
      assert.ok(!history.includes(secret));
    }
    assert.ok(!output.includes(workspaceName));
  } finally {
    await app.close();
  }
});
