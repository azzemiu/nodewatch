import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { PASSWORD } from '../client.js';
import {
  activityOf,
  addAsset,
  archiveAsset,
  assets,
  changeAsset,
  config,
  db,
  findAssets,
  join,
  list,
  open,
  type Person,
  person,
  readAsset,
  restoreAsset,
  send,
  startFixtures,
  stopFixtures,
  untilBlocked,
  workspaceOf,
} from '../workspace-fixtures.js';
import { startApp } from '../support.js';

const LIMIT = 4;
let owner: Person;
let admin: Person;
let member: Person;
let workspaceId: string;

before(async () => {
  await startFixtures([], { WORKSPACE_MAX_ASSETS: String(LIMIT), WORKSPACE_LIMIT_PER_USER: '100' });
  [owner, admin] = await Promise.all([person(), person()]);
});
after(stopFixtures);
beforeEach(async () => {
  workspaceId = await workspaceOf(owner);
  member = await person({ name: { firstName: 'Kim', lastName: 'Unique' } });
  await join(workspaceId, admin, 'ADMIN');
  await join(workspaceId, member, 'MEMBER');
});

const body = (change: object = {}) => ({
  ...{ id: randomUUID(), name: 'Server', type: 'SERVER' },
  ...change,
});
const post = (actor: Person, request: object) => assets(actor, workspaceId, 'POST', '', request);
const outcomes = (answers: { status: number; json: Record<string, unknown> }[]) =>
  answers.map(({ status, json }) => (status < 400 ? status : json['code'])).sort();
const assetEvents = (type?: 'ASSET_CREATED' | 'ASSET_RESPONSIBLE_CHANGED') =>
  db.workspaceEvent.count({
    where: { workspaceId, targetType: 'ASSET', ...(type && { type }) },
  });

/** Holds a row while the requests start, so that all of them meet in the database. */
async function together<Answer>(
  lock: 'counter' | 'asset',
  waiting: number,
  start: () => Promise<Answer>[],
): Promise<Answer[]> {
  let answers: Promise<Answer>[] = [];
  await db.$transaction(
    async (tx) => {
      if (lock === 'counter') {
        await tx.$queryRaw`SELECT 1 FROM "WorkspaceCounter" WHERE "workspaceId" = ${workspaceId}::uuid FOR UPDATE`;
      } else {
        await tx.$queryRaw`SELECT 1 FROM "Asset" WHERE "workspaceId" = ${workspaceId}::uuid FOR UPDATE`;
      }
      answers = start();
      await untilBlocked(waiting);
    },
    { timeout: 20_000 },
  );
  return Promise.all(answers);
}

describe('creating the same asset repeatedly', () => {
  test('a repeated request returns the asset without another number or event', async () => {
    const request = body({ externalInventoryNumber: 'X-1', specs: { memoryGb: 8 } });
    const first = await post(owner, request);
    // The client has lost the answer, and also writes the ID and the texts differently.
    const again = { ...request, id: request.id.toUpperCase(), name: ' Server ' };
    const second = await post(owner, again);
    assert.deepEqual([first.status, second.status], [201, 200]);
    assert.deepEqual(second.json, first.json);
    assert.equal(await assetEvents(), 1);
    assert.equal((await addAsset(owner, workspaceId)).asset.inventoryNumber, 2);
  });

  test('another content, another person and a changed asset are conflicts', async () => {
    const request = body();
    await post(owner, request);
    const answers = [await post(owner, { ...request, name: 'Other' }), await post(admin, request)];
    await changeAsset(owner, workspaceId, request.id, { version: 1, name: 'Edited' });
    answers.push(await post(owner, request));
    assert.deepEqual(outcomes(answers), Array(3).fill('ASSET_ID_TAKEN'));
    assert.equal((await readAsset(owner, workspaceId, request.id)).asset.version, 2);
  });

  test('the same ID in another workspace has nothing to do with it', async () => {
    const other = await workspaceOf(owner, 'Other');
    const request = body();
    await post(owner, request);
    const { status, json } = await assets(owner, other, 'POST', '', { ...request, name: 'B' });
    assert.equal(status, 201);
    assert.equal((json['asset'] as { inventoryNumber: number }).inventoryNumber, 1);
  });

  test('simultaneous requests create one asset', async () => {
    await addAsset(owner, workspaceId);
    const request = body({ externalInventoryNumber: 'X-1' });
    const answers = await together('counter', 5, () =>
      Array.from({ length: 5 }, () => post(owner, request)),
    );
    assert.deepEqual(outcomes(answers), [200, 200, 200, 200, 201]);
    assert.equal(await db.asset.count({ where: { workspaceId } }), 2);
    assert.equal(await assetEvents(), 2);
    assert.equal((await addAsset(owner, workspaceId)).asset.inventoryNumber, 3);
  });

  test('simultaneous requests with the same ID and other contents never mix', async () => {
    await addAsset(owner, workspaceId);
    const id = randomUUID();
    const answers = await together('counter', 2, () => [
      post(owner, body({ id, name: 'A' })),
      post(owner, body({ id, name: 'B' })),
    ]);
    assert.deepEqual(outcomes(answers), [201, 'ASSET_ID_TAKEN']);
  });

  test('simultaneous requests with one external number create one asset', async () => {
    await addAsset(owner, workspaceId);
    const answers = await together('counter', 2, () => [
      post(owner, body({ externalInventoryNumber: 'X-9' })),
      post(admin, body({ externalInventoryNumber: 'x-9' })),
    ]);
    assert.deepEqual(outcomes(answers), [201, 'EXTERNAL_INVENTORY_NUMBER_TAKEN']);
  });
});

describe('the limit', () => {
  test('holds for simultaneous requests, and a repeated one still gets its asset', async () => {
    for (let index = 1; index < LIMIT; index += 1) await addAsset(owner, workspaceId);
    const request = body();
    const answers = await together('counter', 4, () => [
      post(owner, request),
      post(owner, request),
      post(admin, body()),
      post(admin, body()),
    ]);
    const codes = outcomes(answers);
    const full = codes.filter((code) => code === 'ASSET_LIMIT_REACHED').length;
    // Either the repeated request has won, or one of the two others.
    assert.ok(full === 2 || full === 3, JSON.stringify(codes));
    assert.equal(await db.asset.count({ where: { workspaceId } }), LIMIT);
    const [counter] = await db.workspaceCounter.findMany({ where: { workspaceId } });
    assert.equal(counter?.lastInventoryNumber, LIMIT, 'refused requests take no number');
  });

  test('counts assets, not numbers, and also archived ones', async () => {
    // Numbers of the past that no asset has any more.
    await addAsset(owner, workspaceId);
    await db.workspaceCounter.update({
      where: { workspaceId },
      data: { lastInventoryNumber: 100 },
    });
    const second = await addAsset(owner, workspaceId);
    assert.equal(second.asset.inventoryNumber, 101);
    await archiveAsset(owner, workspaceId, second.asset.id, 1);
    for (let count = 2; count < LIMIT; count += 1) await addAsset(owner, workspaceId);
    const refused = await post(owner, body());
    assert.deepEqual([refused.status, refused.json['code']], [409, 'ASSET_LIMIT_REACHED']);
    assert.match(String(refused.json['message']), new RegExp(`${LIMIT} assets`));
    // An archived asset already counts.
    await restoreAsset(owner, workspaceId, second.asset.id, 2);
    // Another workspace has its own limit.
    await addAsset(owner, await workspaceOf(owner, 'Other'));
  });
});

test('a deletion of the workspace waits for a creation, or refuses it', async () => {
  await addAsset(owner, workspaceId);
  const confirmed = { currentPassword: PASSWORD, workspaceName: 'Engineering' };
  const [created, deleted] = await together('counter', 1, () => [
    post(admin, body()),
    send(owner, 'POST', `workspaces/${workspaceId}/delete`, confirmed),
  ]);
  assert.deepEqual([created?.status, deleted?.status], [201, 200]);
  // Nothing is lost: a restored workspace would have both.
  assert.equal(await db.asset.count({ where: { workspaceId } }), 2);
  assert.equal((await post(admin, body())).status, 404);
});

test('changes have a limit for each account, and reading has none', async () => {
  const app = await startApp(config({ ASSET_CHANGE_LIMIT_PER_USER: '2' }));
  try {
    const url = `${app.baseUrl}/api/v1/auth`;
    const [busy, other] = [await person({ url }), await person({ url })];
    const own = await workspaceOf(busy);
    await join(own, other, 'ADMIN');
    const { asset } = await addAsset(busy, own);
    await changeAsset(busy, own, asset.id, { version: 1, name: 'x' });
    const { status } = await assets(busy, own, 'POST', `/${asset.id}/archive`, { version: 2 });
    assert.equal(status, 429);
    assert.equal((await readAsset(busy, own, asset.id)).asset.archivedAt, null);
    await archiveAsset(other, own, asset.id, 2);
  } finally {
    await app.app.close();
  }
});

describe('changing one asset at the same time', () => {
  test('only one of two changes of the same version is stored', async () => {
    const { asset } = await addAsset(owner, workspaceId);
    const path = `/${asset.id}`;
    const answers = await together('asset', 4, () => [
      assets(owner, workspaceId, 'PATCH', path, { version: 1, name: 'A' }),
      assets(admin, workspaceId, 'PATCH', path, { version: 1, criticality: 'HIGH' }),
      assets(admin, workspaceId, 'PATCH', path, { version: 1, name: 'C' }),
      assets(owner, workspaceId, 'POST', `${path}/archive`, { version: 1 }),
    ]);
    const codes = outcomes(answers);
    assert.equal(codes.filter((code) => code === 200).length, 1, JSON.stringify(codes));
    const after = await readAsset(owner, workspaceId, asset.id);
    assert.equal(after.asset.version, 2);
    assert.equal(await assetEvents(), 2);
  });

  test('simultaneous archiving succeeds for everybody with one event', async () => {
    const { asset } = await addAsset(owner, workspaceId);
    const answers = await together('asset', 3, () =>
      Array.from({ length: 3 }, () =>
        assets(owner, workspaceId, 'POST', `/${asset.id}/archive`, { version: 1 }),
      ),
    );
    assert.deepEqual(outcomes(answers), [200, 200, 200]);
    assert.equal(await assetEvents(), 2);
  });
});

describe('losing access while a change waits', () => {
  // The approved behavior: a request that has passed the guard may finish, and no later one starts.
  const losses = {
    'a demotion': () =>
      send(owner, 'PATCH', `workspaces/${workspaceId}/members/${admin.id}`, { role: 'VIEWER' }),
    'a removal': () => send(owner, 'DELETE', `workspaces/${workspaceId}/members/${admin.id}`),
    'a deletion of the workspace': () =>
      send(owner, 'POST', `workspaces/${workspaceId}/delete`, {
        ...{ currentPassword: PASSWORD, workspaceName: 'Engineering' },
      }),
  };
  for (const [name, lose] of Object.entries(losses)) {
    test(`${name} lets one change finish completely, and refuses the next`, async () => {
      const { asset } = await addAsset(owner, workspaceId);
      const change = (version: number) =>
        assets(admin, workspaceId, 'PATCH', `/${asset.id}`, { version, name: `v${version}` });
      const [finished] = await together('asset', 1, () => [
        change(1),
        // Does not wait for the asset, so it is over before the change continues.
        untilBlocked(1).then(async () => {
          const lost = await lose();
          assert.equal(lost.status, 200, lost.text);
          return lost;
        }),
      ]);
      assert.equal(finished?.status, 200);
      const next = await change(2);
      assert.deepEqual(next.status, name === 'a demotion' ? 403 : 404);
      const row = await db.asset.findFirstOrThrow({ where: { workspaceId } });
      assert.deepEqual([row.name, row.version], ['v1', 2]);
      const events = await db.workspaceEvent.findMany({
        where: { workspaceId, targetId: asset.id, type: 'ASSET_UPDATED' },
      });
      assert.deepEqual(
        events.map(({ actorId, metadata }) => [actorId, metadata]),
        [[admin.id, { fields: ['name'] }]],
      );
    });
  }
});

describe('responsibility', () => {
  const memberPath = () => `workspaces/${workspaceId}/members/${member.id}`;

  test('a demotion while an assignment waits never leaves a viewer responsible', async () => {
    const { asset } = await addAsset(owner, workspaceId);
    // The assignment holds the membership and waits for the asset. The demotion waits for it.
    const [assigned, demoted] = await together('asset', 2, () => {
      const assignment = assets(owner, workspaceId, 'PATCH', `/${asset.id}`, {
        ...{ version: 1, responsibleId: member.id },
      });
      const demotion = untilBlocked(1).then(() =>
        send(admin, 'PATCH', memberPath(), { role: 'VIEWER' }),
      );
      return [assignment, demotion];
    });
    assert.deepEqual([assigned?.status, demoted?.status], [200, 200]);
    const after = await readAsset(owner, workspaceId, asset.id);
    assert.deepEqual([after.asset.responsible, after.asset.version], [null, 3]);
    assert.equal(await assetEvents('ASSET_RESPONSIBLE_CHANGED'), 2);
    const again = await assets(owner, workspaceId, 'PATCH', `/${asset.id}`, {
      ...{ version: 3, responsibleId: member.id },
    });
    assert.deepEqual([again.status, again.json['code']], [409, 'MEMBER_CANNOT_RECEIVE_WORK']);
  });

  test('many assignments and removals at once always end in a valid state', async () => {
    const ids = [];
    for (let index = 0; index < 3; index += 1) {
      ids.push((await addAsset(owner, workspaceId)).asset.id);
    }
    const answers = await Promise.all([
      ...ids.map((id) =>
        assets(owner, workspaceId, 'PATCH', `/${id}`, { version: 1, responsibleId: member.id }),
      ),
      send(admin, 'DELETE', memberPath()),
      ...ids.map((id) => assets(admin, workspaceId, 'PATCH', `/${id}`, { version: 1, name: 'x' })),
    ]);
    for (const { status, text } of answers) assert.ok([200, 404, 409].includes(status), text);
    assert.equal(await db.asset.count({ where: { workspaceId, ownerId: member.id } }), 0);
  });

  test('a removal that has waited does not turn back the time of the last change', async () => {
    const { asset } = await addAsset(owner, workspaceId, { responsibleId: member.id });
    let removed: ReturnType<typeof send> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Asset" WHERE id = ${asset.id}::uuid FOR UPDATE`;
      removed = send(admin, 'DELETE', memberPath());
      await untilBlocked(1);
      await tx.asset.update({
        where: { workspaceId_id: { workspaceId, id: asset.id } },
        // Later than the start of the removal, and also than a slightly different clock.
        data: { version: 2, updatedAt: new Date(Date.now() + 1000) },
      });
    });
    assert.equal((await removed)?.status, 200);
    const after = await readAsset(owner, workspaceId, asset.id);
    assert.deepEqual([after.asset.responsible, after.asset.version], [null, 3]);
    assert.ok(Date.parse(after.asset.updatedAt) > Date.now());
  });

  test('a member who leaves loses the assets, also archived ones, and becomes anonymous', async () => {
    const { asset } = await addAsset(owner, workspaceId, { responsibleId: member.id });
    const archived = await addAsset(owner, workspaceId, { responsibleId: member.id });
    await archiveAsset(owner, workspaceId, archived.asset.id, 1);
    assert.equal((await send(member, 'POST', `workspaces/${workspaceId}/leave`)).status, 204);
    for (const [id, version] of [
      [asset.id, 2],
      [archived.asset.id, 3],
    ] as const) {
      const after = await readAsset(owner, workspaceId, id);
      assert.deepEqual([after.asset.responsible, after.asset.version], [null, version]);
    }
    const history = await activityOf(owner, workspaceId, asset.id);
    assert.deepEqual(history.items[0]?.actor, { isMember: false });
    assert.deepEqual(history.items[0]?.change, {
      ...{ type: 'ASSET_RESPONSIBLE_CHANGED', reason: 'MEMBER_LEFT' },
      ...{ previous: { isMember: false }, responsible: null },
    });
    assert.doesNotMatch(JSON.stringify(history), new RegExp(`Unique|${member.id}`));
    assert.equal((await assets(member, workspaceId)).status, 404);
  });

  test('a creator who has left is not named', async () => {
    await db.membership.update({
      where: { workspaceId_userId: { workspaceId, userId: member.id } },
      data: { role: 'ADMIN' },
    });
    const { asset } = await addAsset(member, workspaceId);
    assert.equal((await send(member, 'POST', `workspaces/${workspaceId}/leave`)).status, 204);
    const { details } = await readAsset(admin, workspaceId, asset.id);
    assert.deepEqual(details?.createdBy, { isMember: false });
  });
});

describe('the workspace', () => {
  test('two workspaces share neither assets, external numbers nor counters', async () => {
    const other = await workspaceOf(owner, 'Other');
    const number = { externalInventoryNumber: 'INV-1' };
    const [first, second] = [
      await addAsset(owner, workspaceId, number),
      await addAsset(owner, other, number),
    ];
    assert.deepEqual([first.asset.inventoryNumber, second.asset.inventoryNumber], [1, 1]);
    const { items } = await findAssets(owner, other, 'search=INV-1');
    assert.deepEqual(
      items.map(({ asset }) => asset.id),
      [second.asset.id],
    );
    assert.equal((await assets(admin, other)).status, 404);
  });

  test('a deleted workspace hides its assets, and a restored one has all of them', async () => {
    const { asset } = await addAsset(owner, workspaceId, { responsibleId: member.id });
    const before = await activityOf(owner, workspaceId, asset.id);
    const confirmed = { currentPassword: PASSWORD, workspaceName: 'Engineering' };
    const deleted = await send(owner, 'POST', `workspaces/${workspaceId}/delete`, confirmed);
    assert.equal(deleted.status, 200, deleted.text);
    for (const [method, path, request] of [
      ['GET', ''],
      ['GET', `/${asset.id}`],
      ['GET', `/${asset.id}/activity`],
      ['PATCH', `/${asset.id}`, { version: 1, name: 'x' }],
      ['POST', `/${asset.id}/archive`, { version: 1 }],
    ] as const) {
      const { status, json } = await assets(owner, workspaceId, method, path, request);
      assert.deepEqual([status, json['code']], [404, 'WORKSPACE_NOT_FOUND'], `${method} ${path}`);
    }
    const restored = await send(owner, 'POST', `deleted-workspaces/${workspaceId}/restore`, {
      currentPassword: PASSWORD,
    });
    assert.equal(restored.status, 200, restored.text);
    assert.equal((await open(owner, workspaceId)).status, 200);
    assert.deepEqual((await readAsset(owner, workspaceId, asset.id)).asset, asset);
    assert.deepEqual(await activityOf(owner, workspaceId, asset.id), before);
    assert.ok((await list(owner)).length > 0);
  });
});
