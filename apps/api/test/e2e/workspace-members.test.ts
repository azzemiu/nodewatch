import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import type { WorkspaceRole } from '@nodewatch/shared';
import { reserveInventoryNumbers } from '@nodewatch/db';
import { WorkspaceEventsService } from '../../src/modules/workspaces/workspace-events.service.js';
import { PASSWORD } from '../client.js';
import { startApp } from '../support.js';
import {
  config,
  createAsset,
  db,
  join,
  list,
  open,
  owners,
  type Person,
  person,
  ROLES,
  running,
  send,
  startFixtures,
  stopFixtures,
  untilBlocked,
  workspaceOf,
} from '../workspace-fixtures.js';

before(() => startFixtures());
after(stopFixtures);

const NAME = 'Engineering';

const members = (actor: Person, workspace: string, query = '') =>
  send(actor, 'GET', `workspaces/${workspace}/members${query}`);
const getMember = (actor: Person, workspace: string, id: string) =>
  send(actor, 'GET', `workspaces/${workspace}/members/${id}`);
const setRole = (actor: Person, workspace: string, id: string, role: string) =>
  send(actor, 'PATCH', `workspaces/${workspace}/members/${id}`, { role });
const remove = (actor: Person, workspace: string, id: string) =>
  send(actor, 'DELETE', `workspaces/${workspace}/members/${id}`);
const leave = (actor: Person, workspace: string) =>
  send(actor, 'POST', `workspaces/${workspace}/leave`);
const transfer = (actor: Person, workspace: string, userId: string, change = {}) =>
  send(actor, 'POST', `workspaces/${workspace}/transfer`, {
    userId,
    workspaceName: NAME,
    currentPassword: PASSWORD,
    ...change,
  });

const roleOf = async (workspaceId: string, { id }: Person) =>
  (
    await db.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: id } },
    })
  )?.role;
const eventsOf = (workspaceId: string) =>
  db.workspaceEvent.findMany({ where: { workspaceId }, orderBy: { createdAt: 'asc' } });

/** Creates a workspace with one person for each role. */
async function team(): Promise<{ workspace: string } & Record<WorkspaceRole, Person>> {
  const [owner, admin, member, viewer] = (await Promise.all(ROLES.map(() => person()))) as [
    Person,
    Person,
    Person,
    Person,
  ];
  const workspace = await workspaceOf(owner, NAME);
  await join(workspace, admin, 'ADMIN');
  await join(workspace, member, 'MEMBER');
  await join(workspace, viewer, 'VIEWER');
  return { workspace, OWNER: owner, ADMIN: admin, MEMBER: member, VIEWER: viewer };
}

const addTask = (workspaceId: string, assignee: Person | null, state: 'TODO' | 'DONE' = 'TODO') =>
  db.task.create({ data: { workspaceId, title: 'Task', state, assigneeId: assignee?.id ?? null } });
const addAsset = (workspaceId: string, owner: Person) =>
  createAsset(workspaceId, { ownerId: owner.id });
/** The latest event about a member. Those of the assets belong to the same change. */
const lastMemberEvent = async (workspaceId: string) =>
  (await eventsOf(workspaceId)).filter(({ targetType }) => targetType !== 'ASSET').at(-1);

/** What must be true after any combination of requests. */
async function assertConsistent(workspaceId: string, initial: Map<string, WorkspaceRole>) {
  assert.equal((await owners(workspaceId)).length, 1);
  const viewers = { workspaceId, role: 'VIEWER' as const };
  assert.equal(
    await db.task.count({ where: { workspaceId, state: { not: 'DONE' }, assignee: viewers } }),
    0,
  );
  assert.equal(await db.asset.count({ where: { workspaceId, owner: viewers } }), 0);

  // The history explains every current role, so no change is without event and none is invented.
  const roles = new Map(initial);
  for (const { type, targetId, actorId, metadata } of await eventsOf(workspaceId)) {
    const data = metadata as { previousRole?: WorkspaceRole; role?: WorkspaceRole };
    if (data.previousRole) assert.equal(roles.get(targetId), data.previousRole, type);
    if (type === 'MEMBER_ROLE_CHANGED') roles.set(targetId, data.role as WorkspaceRole);
    if (type === 'MEMBER_REMOVED' || type === 'MEMBER_LEFT') roles.delete(targetId);
    if (type === 'OWNERSHIP_TRANSFERRED') {
      assert.equal(roles.get(actorId), 'OWNER');
      roles.set(actorId, 'ADMIN').set(targetId, 'OWNER');
    }
  }
  const current = await db.membership.findMany({ where: { workspaceId } });
  assert.deepEqual(new Map(current.map(({ userId, role }) => [userId, role])), roles);
}

const initialRoles = (people: Record<WorkspaceRole, Person>) =>
  new Map(ROLES.map((role) => [people[role].id, role]));

describe('the list of members', () => {
  test('shows email addresses only to owners and admins, and to everybody their own', async () => {
    const people = await team();
    for (const role of ROLES) {
      const reader = people[role];
      const seesAll = role === 'OWNER' || role === 'ADMIN';
      const { status, json, text } = await members(reader, people.workspace);
      assert.equal(status, 200);
      const items = json['items'] as Record<string, unknown>[];
      assert.equal(items.length, 4);
      for (const other of ROLES) {
        const { id, client } = people[other];
        const item = items.find(({ userId }) => userId === id);
        assert.ok(item);
        assert.deepEqual(Object.keys(item).sort(), [
          'email',
          'firstName',
          'joinedAt',
          'lastName',
          'role',
          'userId',
        ]);
        assert.equal(item['role'], other);
        const isVisible = seesAll || other === role;
        assert.equal(item['email'], isVisible ? client.email : null);
        assert.equal(text.includes(client.email), isVisible);
        assert.deepEqual((await getMember(reader, people.workspace, id)).json, item);

        // Searching must not confirm an address that is hidden.
        const found = await members(reader, people.workspace, `?search=${client.email}`);
        assert.equal((found.json['items'] as unknown[]).length, isVisible ? 1 : 0);
      }
    }
  });

  test('has pages that neither repeat nor skip anybody', async () => {
    const owner = await person({ name: { firstName: 'Mo', lastName: 'A' } });
    const workspace = await workspaceOf(owner);
    const people = [owner];
    // Several people with the same name, and names with other characters.
    for (const firstName of ['Zoë', 'Alex', 'Alex', 'Alex', 'émile', 'Ben "B"']) {
      const next = await person({ name: { firstName, lastName: 'Morgan' } });
      await join(workspace, next, 'MEMBER');
      people.push(next);
    }
    const all = (await members(owner, workspace)).json;
    assert.equal(all['nextCursor'], null);
    const expected = (all['items'] as { userId: string }[]).map(({ userId }) => userId);
    assert.deepEqual([...expected].sort(), people.map(({ id }) => id).sort());

    for (const limit of [1, 2, 3, 7]) {
      const seen: string[] = [];
      let cursor: string | null = '';
      while (cursor !== null) {
        const query = `?limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`;
        const { status, json } = await members(owner, workspace, query);
        assert.equal(status, 200);
        const items = json['items'] as { userId: string }[];
        assert.ok(items.length <= limit);
        seen.push(...items.map(({ userId }) => userId));
        cursor = json['nextCursor'] as string | null;
      }
      assert.deepEqual(seen, expected, `pages of ${limit}`);
    }

    // The last person of the first page is removed before the second page is loaded.
    const first = (await members(owner, workspace, '?limit=2&role=MEMBER')).json;
    const [, last] = first['items'] as { userId: string }[];
    assert.equal((await remove(owner, workspace, last?.userId ?? '')).status, 200);
    const second = await members(
      owner,
      workspace,
      `?role=MEMBER&cursor=${String(first['nextCursor'])}`,
    );
    assert.equal((second.json['items'] as unknown[]).length, 4);
  });

  test('can be searched by name and filtered by role', async () => {
    const { workspace, OWNER } = await team();
    const special = await person({ name: { firstName: 'Per%cent', lastName: "O'Neil" } });
    await join(workspace, special, 'VIEWER');
    const count = async (query: string) => {
      const { status, json } = await members(OWNER, workspace, query);
      assert.equal(status, 200, query);
      return (json['items'] as unknown[]).length;
    };
    assert.equal(await count('?role=VIEWER'), 2);
    assert.equal(await count('?role=VIEWER&search=morgan'), 1);
    assert.equal(await count('?search=%25'), 1);
    assert.equal(await count('?search=_'), 0);
    assert.equal(await count(`?search=${encodeURIComponent("cent o'ne")}`), 1);
    assert.equal(await count('?search='), 5);
  });

  test('rejects invalid queries', async () => {
    const { workspace, OWNER } = await team();
    const foreign = Buffer.from('["a","b","c"]').toString('base64url');
    for (const query of [
      'limit=0',
      'limit=101',
      'limit=abc',
      'limit=1.5',
      'role=BOSS',
      'role=ADMIN&role=OWNER',
      `search=${'x'.repeat(101)}`,
      'search=%00',
      'cursor=',
      'cursor=abc',
      `cursor=${foreign}`,
      'page=2',
      'workspaceId=x',
    ]) {
      const { status, json } = await members(OWNER, workspace, `?${query}`);
      assert.equal(status, 400, query);
      assert.equal(json['code'], 'VALIDATION_ERROR');
    }
  });
});

describe('managing members', () => {
  /** Written by hand from the approved rules. Everything else is forbidden. */
  const MANAGES: Record<WorkspaceRole, WorkspaceRole[]> = {
    OWNER: ['ADMIN', 'MEMBER', 'VIEWER'],
    ADMIN: ['MEMBER', 'VIEWER'],
    MEMBER: [],
    VIEWER: [],
  };

  for (const actorRole of ROLES) {
    test(`${actorRole} can manage ${MANAGES[actorRole].join(', ') || 'nobody'}`, async () => {
      const { workspace, ...people } = await team();
      const actor = people[actorRole];
      const other = await person();
      await join(workspace, other, 'MEMBER');
      const place = async (role: WorkspaceRole) => {
        await db.membership.update({
          where: { workspaceId_userId: { workspaceId: workspace, userId: other.id } },
          data: { role },
        });
      };
      const permitted = MANAGES[actorRole];

      for (const current of ['ADMIN', 'MEMBER', 'VIEWER'] as const) {
        for (const next of ['ADMIN', 'MEMBER', 'VIEWER'] as const) {
          await place(current);
          const allowed = permitted.includes(current) && permitted.includes(next);
          const { status, json } = await setRole(actor, workspace, other.id, next);
          assert.equal(status, allowed ? 200 : 403, `${current} to ${next}`);
          if (!allowed) assert.equal(json['code'], 'PERMISSION_DENIED');
          assert.equal(await roleOf(workspace, other), allowed ? next : current);
        }
        await place(current);
        const allowed = permitted.includes(current);
        assert.equal((await remove(actor, workspace, other.id)).status, allowed ? 200 : 403);
        assert.equal(await roleOf(workspace, other), allowed ? undefined : current);
        if (allowed) await join(workspace, other, current);
      }

      if (actorRole !== 'OWNER') {
        for (const attempt of [
          () => setRole(actor, workspace, people.OWNER.id, 'VIEWER'),
          () => remove(actor, workspace, people.OWNER.id),
          () => transfer(actor, workspace, actor.id),
        ]) {
          const { status, json } = await attempt();
          assert.equal(status, 403);
          assert.equal(json['code'], 'PERMISSION_DENIED');
        }
        assert.deepEqual(await owners(workspace), [{ userId: people.OWNER.id }]);
      }
    });
  }

  test('nobody can change the own role, remove themselves or appoint an owner', async () => {
    const { workspace, ...people } = await team();
    for (const role of ['OWNER', 'ADMIN'] as const) {
      const actor = people[role];
      for (const { status, json } of [
        await setRole(actor, workspace, actor.id, 'MEMBER'),
        await remove(actor, workspace, actor.id),
      ]) {
        assert.equal(status, 409);
        assert.equal(json['code'], 'OWN_MEMBERSHIP');
      }
      const { status, json } = await setRole(actor, workspace, people.MEMBER.id, 'OWNER');
      assert.equal(status, 400);
      assert.equal(json['code'], 'VALIDATION_ERROR');
      assert.equal(await roleOf(workspace, actor), role);
    }
    await assertConsistent(workspace, initialRoles(people));
    assert.equal((await eventsOf(workspace)).length, 1);
  });

  test('an ID in upper case is the same ID', async () => {
    const owner = await person();
    const workspace = await workspaceOf(owner, 'Engineering');
    const own = `workspaces/${workspace.toUpperCase()}/members/${owner.id.toUpperCase()}`;
    assert.equal((await send(owner, 'GET', own)).json['userId'], owner.id);
    const answers = [
      await send(owner, 'PATCH', own, { role: 'VIEWER' }),
      await send(owner, 'DELETE', own),
      await send(owner, 'POST', `workspaces/${workspace}/transfer`, {
        userId: owner.id.toUpperCase(),
        workspaceName: 'Engineering',
        currentPassword: PASSWORD,
      }),
    ];
    assert.deepEqual(
      answers.map(({ status }) => status),
      [409, 409, 409],
    );
    assert.deepEqual(
      (await eventsOf(workspace)).map(({ type }) => type),
      ['WORKSPACE_CREATED'],
    );
  });

  test('people of other workspaces cannot be reached', async () => {
    const [mine, theirs] = [await team(), await team()];
    for (const id of [theirs.MEMBER.id, randomUUID(), 'invalid']) {
      for (const { status, json } of [
        await getMember(mine.OWNER, mine.workspace, id),
        await setRole(mine.OWNER, mine.workspace, id, 'VIEWER'),
        await remove(mine.OWNER, mine.workspace, id),
      ]) {
        assert.equal(status, 404);
        assert.equal(json['code'], 'MEMBER_NOT_FOUND');
      }
    }
    for (const { status, json } of [
      await members(mine.OWNER, theirs.workspace),
      await getMember(mine.OWNER, theirs.workspace, theirs.MEMBER.id),
      await setRole(mine.OWNER, theirs.workspace, theirs.MEMBER.id, 'VIEWER'),
      await remove(mine.OWNER, theirs.workspace, theirs.MEMBER.id),
      await leave(mine.OWNER, theirs.workspace),
      await transfer(mine.OWNER, theirs.workspace, mine.OWNER.id),
    ]) {
      assert.equal(status, 404);
      assert.equal(json['code'], 'WORKSPACE_NOT_FOUND');
    }
    await assertConsistent(theirs.workspace, initialRoles(theirs));
  });

  test('the same role again changes and records nothing', async () => {
    const { workspace, OWNER, MEMBER } = await team();
    await addTask(workspace, MEMBER);
    const { status, json } = await setRole(OWNER, workspace, MEMBER.id, 'MEMBER');
    assert.equal(status, 200);
    assert.equal(json['unassignedTasks'], 0);
    assert.equal(await db.task.count({ where: { assigneeId: MEMBER.id } }), 1);
    assert.equal((await eventsOf(workspace)).length, 1);
  });

  test('changes are limited for each account', async () => {
    const { app, baseUrl } = await startApp(config({ WORKSPACE_CHANGE_LIMIT_PER_USER: '2' }));
    try {
      const owner = await person({ url: `${baseUrl}/api/v1/auth` });
      const workspace = await workspaceOf(owner);
      const statuses: number[] = [];
      for (let i = 0; i < 3; i++) {
        statuses.push((await setRole(owner, workspace, randomUUID(), 'VIEWER')).status);
      }
      assert.deepEqual(statuses, [404, 404, 429]);
    } finally {
      await app.close();
    }
  });
});

describe('work of a member', () => {
  test('is unassigned by a demotion to viewer, except for finished tasks', async () => {
    const { workspace, OWNER, MEMBER, ADMIN } = await team();
    const [active, done] = [
      await addTask(workspace, MEMBER),
      await addTask(workspace, MEMBER, 'DONE'),
    ];
    const others = await addTask(workspace, ADMIN);
    await addAsset(workspace, MEMBER);

    const { status, json } = await setRole(OWNER, workspace, MEMBER.id, 'VIEWER');
    assert.equal(status, 200);
    const { joinedAt, ...rest } = json;
    assert.equal(typeof joinedAt, 'string');
    assert.deepEqual(rest, {
      userId: MEMBER.id,
      firstName: 'Alex',
      lastName: 'Morgan',
      email: MEMBER.client.email,
      role: 'VIEWER',
      unassignedTasks: 1,
      assetsWithoutOwner: 1,
    });
    const assignees = await db.task.findMany({ where: { workspaceId: workspace } });
    const byId = new Map(assignees.map((task) => [task.id, task]));
    assert.equal(byId.get(active.id)?.assigneeId, null);
    assert.equal(byId.get(done.id)?.assigneeId, MEMBER.id);
    assert.equal(byId.get(others.id)?.assigneeId, ADMIN.id);
    await assert.rejects(addTask(workspace, MEMBER), /viewer cannot receive work/);
    await assert.rejects(addAsset(workspace, MEMBER), /viewer cannot receive work/);

    const event = await lastMemberEvent(workspace);
    assert.equal(event?.type, 'MEMBER_ROLE_CHANGED');
    assert.equal(event.actorId, OWNER.id);
    assert.equal(event.targetType, 'MEMBER');
    assert.equal(event.targetId, MEMBER.id);
    assert.deepEqual(event.metadata, {
      previousRole: 'MEMBER',
      role: 'VIEWER',
      unassignedTasks: 1,
      assetsWithoutOwner: 1,
    });
  });

  test('stays when an admin becomes a member', async () => {
    const { workspace, OWNER, ADMIN } = await team();
    await addTask(workspace, ADMIN);
    await addAsset(workspace, ADMIN);
    assert.equal((await setRole(OWNER, workspace, ADMIN.id, 'MEMBER')).status, 200);
    assert.equal(await db.task.count({ where: { assigneeId: ADMIN.id } }), 1);
    assert.equal(await db.asset.count({ where: { ownerId: ADMIN.id } }), 1);
  });

  for (const how of ['removed', 'leaving'] as const) {
    test(`is unassigned when the member is ${how}, and nobody is credited with finished tasks`, async () => {
      const { workspace, OWNER, ADMIN, MEMBER } = await team();
      const elsewhere = await workspaceOf(MEMBER, 'Own');
      const ownTask = await addTask(elsewhere, MEMBER);
      await addTask(workspace, MEMBER);
      await addAsset(workspace, MEMBER);
      const done = await addTask(workspace, MEMBER, 'DONE');
      const finishedByOther = await addTask(workspace, MEMBER, 'DONE');
      await db.task.updateMany({
        where: { id: finishedByOther.id },
        data: { completedById: ADMIN.id },
      });

      if (how === 'removed') {
        const { status, json } = await remove(OWNER, workspace, MEMBER.id);
        assert.equal(status, 200);
        assert.deepEqual(json, { unassignedTasks: 1, assetsWithoutOwner: 1 });
      } else {
        const { status, text } = await leave(MEMBER, workspace);
        assert.equal(status, 204);
        assert.equal(text, '');
      }

      // The access ends at once, but neither the session nor other workspaces are affected.
      const { status, json } = await open(MEMBER, workspace);
      assert.equal(status, 404);
      assert.equal(json['code'], 'WORKSPACE_NOT_FOUND');
      assert.deepEqual(
        (await list(MEMBER)).map(({ id }) => id),
        [elsewhere],
      );
      assert.equal(await MEMBER.client.status(), 200);
      assert.equal(
        (await db.task.findFirstOrThrow({ where: { id: ownTask.id } })).assigneeId,
        MEMBER.id,
      );

      const task = (id: string) => db.task.findFirstOrThrow({ where: { id } });
      assert.equal((await task(done.id)).assigneeId, null);
      // Unknown stays unknown. The assignee may not be the person who finished it.
      assert.equal((await task(done.id)).completedById, null);
      assert.equal((await task(finishedByOther.id)).completedById, ADMIN.id);
      const event = await lastMemberEvent(workspace);
      assert.equal(event?.type, how === 'removed' ? 'MEMBER_REMOVED' : 'MEMBER_LEFT');
      assert.equal(event.actorId, how === 'removed' ? OWNER.id : MEMBER.id);
      assert.equal(event.targetId, MEMBER.id);
      assert.deepEqual(event.metadata, {
        previousRole: 'MEMBER',
        unassignedTasks: 1,
        assetsWithoutOwner: 1,
      });
    });
  }
});

describe('leaving', () => {
  test('works for every role except the owner', async () => {
    const { workspace, ...people } = await team();
    const refused = await leave(people.OWNER, workspace);
    assert.equal(refused.status, 409);
    assert.equal(refused.json['code'], 'OWNER_CANNOT_LEAVE');
    for (const role of ['ADMIN', 'MEMBER', 'VIEWER'] as const) {
      assert.equal((await leave(people[role], workspace)).status, 204, role);
      assert.equal((await leave(people[role], workspace)).status, 404, role);
    }
    const alone = await leave(people.OWNER, workspace);
    assert.equal(alone.status, 409);
    assert.equal(alone.json['code'], 'OWNER_IS_ONLY_MEMBER');
    assert.match(String(alone.json['message']), /Delete the workspace/);
    await assertConsistent(workspace, initialRoles(people));
  });
});

describe('transferring the ownership', () => {
  test('makes the member the owner and the previous owner an admin', async () => {
    const { workspace, ...people } = await team();
    const { OWNER, MEMBER } = people;
    await addTask(workspace, OWNER);
    const { status, json } = await transfer(OWNER, workspace, MEMBER.id);
    assert.equal(status, 200);
    assert.equal(json['id'], workspace);
    assert.equal(json['role'], 'ADMIN');
    assert.ok(!(json['permissions'] as string[]).includes('ownership:transfer'));
    assert.equal((await open(MEMBER, workspace)).json['role'], 'OWNER');
    assert.equal(await db.task.count({ where: { assigneeId: OWNER.id } }), 1);

    const event = await lastMemberEvent(workspace);
    assert.equal(event?.type, 'OWNERSHIP_TRANSFERRED');
    assert.equal(event.actorId, OWNER.id);
    assert.equal(event.targetId, MEMBER.id);
    assert.deepEqual(event.metadata, { previousRole: 'MEMBER', previousOwnerRole: 'ADMIN' });
    await assertConsistent(workspace, initialRoles(people));

    // The previous owner has lost the rights at once, and can leave now.
    assert.equal((await transfer(OWNER, workspace, OWNER.id)).status, 403);
    assert.equal((await leave(OWNER, workspace)).status, 204);
  });

  test('is refused without a changed row or an event', async () => {
    const { workspace, ...people } = await team();
    const { OWNER, MEMBER } = people;
    const unverified = await person({ verified: false });
    await join(workspace, unverified, 'ADMIN');
    const stranger = await person();
    const cases: [string, number, string, () => ReturnType<typeof transfer>][] = [
      [
        'wrong password',
        400,
        'INVALID_CURRENT_PASSWORD',
        () => transfer(OWNER, workspace, MEMBER.id, { currentPassword: 'wrong' }),
      ],
      [
        'trimmed password',
        400,
        'INVALID_CURRENT_PASSWORD',
        () => transfer(OWNER, workspace, MEMBER.id, { currentPassword: PASSWORD.trim() }),
      ],
      [
        'missing password',
        400,
        'VALIDATION_ERROR',
        () => transfer(OWNER, workspace, MEMBER.id, { currentPassword: undefined }),
      ],
      [
        'wrong name',
        400,
        'CONFIRMATION_MISMATCH',
        () => transfer(OWNER, workspace, MEMBER.id, { workspaceName: 'engineering' }),
      ],
      ['oneself', 409, 'OWN_MEMBERSHIP', () => transfer(OWNER, workspace, OWNER.id)],
      ['a stranger', 404, 'MEMBER_NOT_FOUND', () => transfer(OWNER, workspace, stranger.id)],
      ['nobody', 404, 'MEMBER_NOT_FOUND', () => transfer(OWNER, workspace, randomUUID())],
      ['an invalid ID', 400, 'VALIDATION_ERROR', () => transfer(OWNER, workspace, 'x')],
      [
        'an unverified member',
        409,
        'MEMBER_NOT_VERIFIED',
        () => transfer(OWNER, workspace, unverified.id),
      ],
    ];
    for (const [name, status, code, attempt] of cases) {
      const answer = await attempt();
      assert.equal(answer.status, status, name);
      assert.equal(answer.json['code'], code, name);
    }
    await assertConsistent(
      workspace,
      new Map([...initialRoles(people), [unverified.id, 'ADMIN' as const]]),
    );
    assert.equal((await eventsOf(workspace)).length, 1);
  });

  test('needs the password that is valid when the change happens', async () => {
    const { workspace, OWNER, MEMBER } = await team();
    let pending: ReturnType<typeof transfer> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${OWNER.id}::uuid FOR NO KEY UPDATE`;
      pending = transfer(OWNER, workspace, MEMBER.id);
      await untilBlocked(1);
      await tx.passwordCredential.update({
        where: { userId: OWNER.id },
        data: { passwordHash: 'replaced' },
      });
    });
    assert.equal((await pending)?.json['code'], 'INVALID_CURRENT_PASSWORD');
    assert.deepEqual(await owners(workspace), [{ userId: OWNER.id }]);
  });

  test('shares the limit of password attempts with deleting the workspace', async () => {
    const { app, baseUrl } = await startApp(config({ AUTH_REAUTHENTICATION_LIMIT: '3' }));
    try {
      const owner = await person({ url: `${baseUrl}/api/v1/auth` });
      const [first, second] = [await workspaceOf(owner), await workspaceOf(owner)];
      const guess = { workspaceName: NAME, currentPassword: 'guess' };
      const statuses = [
        (await transfer(owner, first, randomUUID(), guess)).status,
        (await send(owner, 'POST', `workspaces/${second}/delete`, guess)).status,
        (await send(owner, 'POST', `workspaces/${first}/delete`, guess)).status,
        (await transfer(owner, second, randomUUID())).status,
        (await send(owner, 'POST', `workspaces/${second}/delete`, guess)).status,
      ];
      assert.deepEqual(statuses, [400, 400, 400, 429, 429]);
    } finally {
      await app.close();
    }
  });
});

test('every asset tells why nobody is responsible any more', async () => {
  for (const [reason, end] of [
    ['MEMBER_REMOVED', (w, { OWNER, MEMBER }) => remove(OWNER, w, MEMBER.id)],
    ['MEMBER_LEFT', (w, { MEMBER }) => leave(MEMBER, w)],
    ['MEMBER_BECAME_VIEWER', (w, { OWNER, MEMBER }) => setRole(OWNER, w, MEMBER.id, 'VIEWER')],
  ] as [string, (w: string, people: Record<WorkspaceRole, Person>) => ReturnType<typeof leave>][]) {
    const { workspace, ...people } = await team();
    const { OWNER, ADMIN, MEMBER } = people;
    const own = [
      await createAsset(workspace, { ownerId: MEMBER.id }),
      await createAsset(workspace, { ownerId: MEMBER.id, archivedAt: new Date() }),
    ];
    const other = await createAsset(workspace, { ownerId: ADMIN.id });

    assert.ok((await end(workspace, people)).status < 300);
    const events = (await eventsOf(workspace)).filter(({ targetType }) => targetType === 'ASSET');
    assert.deepEqual(events.map(({ targetId }) => targetId).sort(), own.map(({ id }) => id).sort());
    for (const { type, actorId, metadata } of events) {
      assert.equal(type, 'ASSET_RESPONSIBLE_CHANGED');
      assert.equal(actorId, reason === 'MEMBER_LEFT' ? MEMBER.id : OWNER.id);
      assert.deepEqual(metadata, { previousId: MEMBER.id, responsibleId: null, reason });
    }
    // An archived asset is no work that somebody has to give to another person.
    const { metadata } = (await lastMemberEvent(workspace)) ?? {};
    assert.equal((metadata as { assetsWithoutOwner: number }).assetsWithoutOwner, 1);
    // A form that is still open must notice the change.
    const versions = await db.asset.findMany({ where: { workspaceId: workspace } });
    for (const { id, version, ownerId } of versions) {
      const isOther = id === other.id;
      assert.deepEqual([version, ownerId], isOther ? [1, ADMIN.id] : [2, null]);
    }
  }
});

test('a member with very many assets can be removed', async () => {
  const { workspace, OWNER, MEMBER } = await team();
  const COUNT = 10_000;
  await db.$transaction(async (tx) => {
    const first = await reserveInventoryNumbers(tx, workspace, COUNT);
    await tx.asset.createMany({
      data: Array.from({ length: COUNT }, (_, index) => ({
        ...{ workspaceId: workspace, name: `Asset ${index}`, type: 'SERVER' as const },
        ...{ inventoryNumber: first + index, ownerId: MEMBER.id },
      })),
    });
  });
  const { status, json } = await remove(OWNER, workspace, MEMBER.id);
  assert.deepEqual([status, json['assetsWithoutOwner']], [200, COUNT]);
  const type = 'ASSET_RESPONSIBLE_CHANGED';
  assert.equal(await db.workspaceEvent.count({ where: { workspaceId: workspace, type } }), COUNT);
});

test('a change without its event is rolled back completely', async (t) => {
  const { workspace, ...people } = await team();
  const { OWNER, MEMBER, VIEWER } = people;
  const task = await addTask(workspace, MEMBER);
  await addAsset(workspace, MEMBER);
  t.mock.method(
    running.app.get(WorkspaceEventsService),
    'record',
    (_: unknown, tx: { $executeRaw: typeof db.$executeRaw }) => tx.$executeRaw`SELECT 1 / 0`,
  );
  for (const { status } of [
    await setRole(OWNER, workspace, MEMBER.id, 'VIEWER'),
    await remove(OWNER, workspace, MEMBER.id),
    await leave(MEMBER, workspace),
    await transfer(OWNER, workspace, VIEWER.id),
  ]) {
    assert.equal(status, 500);
  }
  t.mock.restoreAll();
  assert.equal((await db.task.findFirstOrThrow({ where: { id: task.id } })).assigneeId, MEMBER.id);
  assert.equal(await db.asset.count({ where: { ownerId: MEMBER.id } }), 1);
  await assertConsistent(workspace, initialRoles(people));
});

describe('simultaneous requests', () => {
  const ROUNDS = 8;

  /** Holds the workspace, so that the requests wait in the order in which they were sent. */
  async function inOrder(
    workspace: string,
    requests: (() => ReturnType<typeof send>)[],
  ): Promise<Awaited<ReturnType<typeof send>>[]> {
    const pending: ReturnType<typeof send>[] = [];
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Workspace" WHERE id = ${workspace}::uuid FOR UPDATE`;
        for (const request of requests) {
          pending.push(request());
          await untilBlocked(pending.length);
        }
      },
      { timeout: 10_000 },
    );
    return Promise.all(pending);
  }

  test('of an owner who transfers to two people have one winner', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { workspace, ...people } = await team();
      const answers = await Promise.all([
        transfer(people.OWNER, workspace, people.ADMIN.id),
        transfer(people.OWNER, workspace, people.MEMBER.id),
      ]);
      assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 403]);
      await assertConsistent(workspace, initialRoles(people));
    }
  });

  test('to transfer to a member and to remove or change them end in a valid state', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { workspace, ...people } = await team();
      const { OWNER, ADMIN, MEMBER } = people;
      const [transferred, removed] = await Promise.all([
        transfer(OWNER, workspace, MEMBER.id),
        round % 2 === 0
          ? remove(ADMIN, workspace, MEMBER.id)
          : setRole(ADMIN, workspace, MEMBER.id, 'VIEWER'),
      ]);
      // Whoever comes second finds the new situation.
      if (round % 2 === 0) {
        assert.ok(
          (transferred.status === 200 && removed.status === 403) ||
            (transferred.status === 404 && removed.status === 200),
          `${transferred.status} ${removed.status}`,
        );
      } else {
        assert.equal(transferred.status, 200);
        assert.ok([200, 403].includes(removed.status));
      }
      await assertConsistent(workspace, initialRoles(people));
    }
  });

  test('of an admin fail when the admin was demoted or removed first', async () => {
    for (const lose of ['demote', 'remove'] as const) {
      const { workspace, ...people } = await team();
      const { OWNER, ADMIN, MEMBER, VIEWER } = people;
      const [first, second, third] = await inOrder(workspace, [
        () =>
          lose === 'demote'
            ? setRole(OWNER, workspace, ADMIN.id, 'MEMBER')
            : remove(OWNER, workspace, ADMIN.id),
        // The guard has already accepted the admin for both.
        () => remove(ADMIN, workspace, MEMBER.id),
        () => setRole(ADMIN, workspace, VIEWER.id, 'MEMBER'),
      ]);
      assert.equal(first?.status, 200);
      const expected = lose === 'demote' ? 403 : 404;
      assert.deepEqual([second?.status, third?.status], [expected, expected]);
      await assertConsistent(workspace, initialRoles(people));
    }
  });

  test('to remove a person twice succeed once', async () => {
    const { workspace, ...people } = await team();
    const answers = await Promise.all([
      remove(people.OWNER, workspace, people.MEMBER.id),
      remove(people.ADMIN, workspace, people.MEMBER.id),
      leave(people.MEMBER, workspace),
    ]);
    assert.equal(answers.filter(({ status }) => status < 300).length, 1);
    await assertConsistent(workspace, initialRoles(people));
  });

  for (const how of ['remove', 'demote'] as const) {
    test(`to assign work and to ${how} the member leave no invalid work`, async () => {
      const act = (people: Awaited<ReturnType<typeof team>>) =>
        how === 'remove'
          ? remove(people.OWNER, people.workspace, people.MEMBER.id)
          : setRole(people.OWNER, people.workspace, people.MEMBER.id, 'VIEWER');

      // The assignment comes first. The change waits for it and finds the new task.
      const first = await team();
      let pending: ReturnType<typeof send> | undefined;
      await db.$transaction(async (tx) => {
        await tx.task.create({
          data: { workspaceId: first.workspace, title: 'New', assigneeId: first.MEMBER.id },
        });
        pending = act(first);
        await untilBlocked(1);
      });
      const answer = await pending;
      assert.equal(answer?.status, 200);
      assert.equal(answer.json['unassignedTasks'], 1);
      await assertConsistent(first.workspace, initialRoles(first));

      // The change comes first. The assignment waits for it and is refused.
      const second = await team();
      const task = await addTask(second.workspace, null);
      let assignment: Promise<unknown> | undefined;
      await db.$transaction(async (tx) => {
        const key = { workspaceId: second.workspace, userId: second.MEMBER.id };
        if (how === 'remove') {
          await tx.membership.delete({ where: { workspaceId_userId: key } });
        } else {
          await tx.membership.update({
            where: { workspaceId_userId: key },
            data: { role: 'VIEWER' },
          });
        }
        assignment = db.task.update({
          where: { workspaceId_id: { workspaceId: second.workspace, id: task.id } },
          data: { assigneeId: second.MEMBER.id },
        });
        // Without a handler, a rejection would end the process before the assertion below.
        assignment.catch(() => undefined);
        await untilBlocked(1);
      });
      await assert.rejects(assignment as Promise<unknown>);
      assert.equal(await db.task.count({ where: { assigneeId: second.MEMBER.id } }), 0);
    });
  }

  test('of many kinds at once keep every rule', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { workspace, ...people } = await team();
      const { OWNER, ADMIN, MEMBER, VIEWER } = people;
      const assign = () => addTask(workspace, MEMBER).then(...ignoreRefusal);
      const answers = await Promise.all([
        transfer(OWNER, workspace, ADMIN.id),
        setRole(OWNER, workspace, ADMIN.id, 'MEMBER'),
        setRole(ADMIN, workspace, MEMBER.id, 'VIEWER'),
        setRole(OWNER, workspace, MEMBER.id, 'ADMIN'),
        remove(ADMIN, workspace, VIEWER.id),
        leave(VIEWER, workspace),
        leave(MEMBER, workspace),
        assign(),
        assign(),
        assign(),
      ]);
      for (const answer of answers) {
        if (answer) assert.ok(answer.status < 500, answer.text);
      }
      await assertConsistent(workspace, initialRoles(people));
    }
  });
});

/** An assignment may be refused, but only for one of these reasons. */
const ignoreRefusal = [
  () => undefined,
  (error: Error) => {
    assert.match(error.message, /viewer cannot receive work|[Ff]oreign key/);
    return undefined;
  },
] as const;
