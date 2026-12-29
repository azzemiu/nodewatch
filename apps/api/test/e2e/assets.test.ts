import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import { after, before, describe, test } from 'node:test';
import { ASSET_TYPES, permissionsOf } from '@nodewatch/domain';
import type { AssetActivityResponse, AssetType, WorkspaceRole } from '@nodewatch/shared';
import { CREATE_EXAMPLES } from '../../src/modules/assets/asset-examples.js';
import { pageOf } from '../../src/modules/assets/asset-query.js';
import {
  activityOf,
  addAsset,
  archiveAsset,
  assets,
  changeAsset,
  db,
  eventsOf,
  findAssets,
  join,
  type Person,
  person,
  readAsset,
  restoreAsset,
  ROLES,
  running,
  startFixtures,
  stopFixtures,
  workspaceOf,
} from '../workspace-fixtures.js';

let people: Record<WorkspaceRole, Person>;
let owner: Person;

before(async () => {
  await startFixtures([], { SWAGGER_ENABLED: 'true', WORKSPACE_LIMIT_PER_USER: '100' });
  const [first, admin, member, viewer] = await Promise.all([
    person(),
    person(),
    person(),
    person(),
  ]);
  owner = first;
  people = { OWNER: first, ADMIN: admin, MEMBER: member, VIEWER: viewer };
});
after(stopFixtures);

/** A workspace with one person of each role. */
async function team(): Promise<string> {
  const id = await workspaceOf(owner);
  for (const role of ['ADMIN', 'MEMBER', 'VIEWER'] as const) await join(id, people[role], role);
  return id;
}

const stateOf = async (workspaceId: string) => ({
  assets: await db.asset.findMany({ where: { workspaceId }, orderBy: { id: 'asc' } }),
  addresses: await db.assetAddress.findMany({ where: { workspaceId }, orderBy: { id: 'asc' } }),
  tags: await db.assetTag.findMany({ where: { workspaceId }, orderBy: { tagId: 'asc' } }),
  counter: await db.workspaceCounter.findMany({ where: { workspaceId } }),
  events: await eventsOf(workspaceId),
});

/** Sends a request that must be refused, and checks that it has left nothing behind. */
async function refused(
  expected: [status: number, code: string, ...fields: string[]],
  ...request: Parameters<typeof assets>
) {
  const before = await stateOf(request[1]);
  const { status, json, text } = await assets(...request);
  const fields = (json['errors'] as { field: string }[] | undefined)?.map(({ field }) => field);
  assert.deepEqual([status, json['code'], ...(fields ?? [])], expected, text);
  assert.deepEqual(await stateOf(request[1]), before);
  return json;
}

const location = (workspaceId: string, name: string, parentId: string | null = null) =>
  db.location.create({
    data: { workspaceId, name, nameKey: name.toLowerCase(), parentId },
  });
const tag = (workspaceId: string, name: string) =>
  db.tag.create({ data: { workspaceId, name, nameKey: name.toLowerCase() } });

const SECRETS = {
  externalInventoryNumber: 'SECRET-EXT-1',
  description: 'SECRET-DESCRIPTION',
  manufacturer: 'SECRET-MAKER',
  model: 'SECRET-MODEL',
  serialNumber: 'SECRET-SERIAL',
  specs: { cpu: 'SECRET-CPU', memoryGb: 64 },
  addresses: [
    { kind: 'HOSTNAME', value: 'secret-host.example.com', port: 22, label: 'SECRET-LABEL' },
    { kind: 'IP', value: '192.0.2.77' },
  ],
};

describe('creating', () => {
  test('name and type are enough', async () => {
    const workspaceId = await team();
    const id = randomUUID();
    const { asset, details } = await addAsset(people.ADMIN, workspaceId, { id, name: ' Printer ' });
    const { createdAt, updatedAt, statusChangedAt, ...rest } = asset;
    for (const time of [createdAt, updatedAt, statusChangedAt]) assert.ok(Date.parse(time));
    assert.deepEqual(rest, {
      ...{ id, inventoryNumber: 1, name: 'Printer', type: 'SERVER', status: 'ACTIVE' },
      ...{ criticality: 'MEDIUM', environment: null, responsible: null, archivedAt: null },
      version: 1,
    });
    assert.deepEqual(details, {
      ...{ externalInventoryNumber: null, description: null, location: null, tags: [] },
      ...{ manufacturer: null, model: null, serialNumber: null, specs: {}, addresses: [] },
      createdBy: {
        ...{ isMember: true, userId: people.ADMIN.id, firstName: 'Alex', lastName: 'Morgan' },
      },
    });
    const events = (await eventsOf(workspaceId)).filter(({ targetType }) => targetType === 'ASSET');
    assert.deepEqual(
      events.map(({ type, actorId, targetId, metadata }) => ({
        type,
        actorId,
        targetId,
        metadata,
      })),
      [
        {
          ...{ type: 'ASSET_CREATED', actorId: people.ADMIN.id, targetId: id },
          metadata: { assetType: 'SERVER', responsibleId: null },
        },
      ],
    );
    assert.equal(await db.monitor.count({ where: { workspaceId } }), 0);
    assert.equal(await db.incident.count({ where: { workspaceId } }), 0);
    assert.equal(await db.task.count({ where: { workspaceId } }), 0);
  });

  test('every type and every documented example', async () => {
    const workspaceId = await team();
    for (const type of Object.keys(ASSET_TYPES) as AssetType[]) {
      assert.equal((await addAsset(owner, workspaceId, { name: type, type })).asset.type, type);
    }
    for (const { value } of Object.values(CREATE_EXAMPLES)) {
      const { asset, details } = await addAsset(owner, workspaceId, value);
      assert.equal(asset.name, value.name);
      if ('specs' in value) assert.deepEqual(details?.specs, value.specs);
    }
  });

  test('nothing connects to the addresses', async (t) => {
    const workspaceId = await team();
    const connect = t.mock.method(net.Socket.prototype, 'connect');
    const { asset } = await addAsset(owner, workspaceId, {
      addresses: [
        { kind: 'IP', value: '192.0.2.10', port: 81 },
        { kind: 'HOSTNAME', value: 'untouched.example.com' },
        { kind: 'URL', value: 'https://untouched.example.com/' },
      ],
    });
    await changeAsset(owner, workspaceId, asset.id, {
      ...{ version: 1, addresses: [{ kind: 'IP', value: '192.0.2.11' }] },
    });
    // Proves that the test would notice a connection.
    net.connect({ host: '127.0.0.1', port: 1 }).on('error', () => {});
    const targets = JSON.stringify(connect.mock.calls.map((call) => call.arguments));
    assert.match(targets, /127\.0\.0\.1/);
    assert.doesNotMatch(targets, /192\.0\.2|untouched/);
  });

  test('invalid requests take no number and leave nothing', async () => {
    const workspaceId = await team();
    const [other, stranger] = [await workspaceOf(owner, 'Other'), await person()];
    const [place, label] = [await location(other, 'Room'), await tag(other, 'Tag')];
    const attempt = (expected: Parameters<typeof refused>[0], body: object) =>
      refused(expected, owner, workspaceId, 'POST', '', {
        ...{ id: randomUUID(), name: 'A', type: 'SERVER' },
        ...body,
      });
    const invalid = (...fields: string[]) => [400, 'VALIDATION_ERROR', ...fields] as const;
    await attempt([...invalid('name')], { name: '\u200b' });
    await attempt([...invalid('specs.firmwareVersion2')], { specs: { firmwareVersion2: '1' } });
    await attempt([...invalid('specs.memoryGb')], { specs: { memoryGb: '64' } });
    await attempt([...invalid('addresses.0.value')], {
      addresses: [{ kind: 'URL', value: 'https://user:password@example.com/' }],
    });
    await attempt([...invalid('manufacturer')], { type: 'WEBSITE', manufacturer: 'Dell' });
    const address = { kind: 'IP', value: '192.0.2.1' };
    for (const addresses of [[[address]], [address, []]]) {
      await attempt([...invalid('addresses')], { addresses });
    }
    for (const addresses of [[null], ['192.0.2.1']]) {
      await attempt([...invalid('addresses', 'addresses.0')], { addresses });
    }
    await attempt([404, 'MEMBER_NOT_FOUND'], { responsibleId: stranger.id });
    await attempt([404, 'MEMBER_NOT_FOUND'], { responsibleId: randomUUID() });
    await attempt([409, 'MEMBER_CANNOT_RECEIVE_WORK'], { responsibleId: people.VIEWER.id });
    await attempt([404, 'LOCATION_NOT_FOUND'], { locationId: place.id });
    await attempt([404, 'TAG_NOT_FOUND'], { tagIds: [label.id] });
    const { asset } = await addAsset(owner, workspaceId);
    assert.equal(asset.inventoryNumber, 1);
  });
});

describe('what each role sees', () => {
  const OVERVIEW = [
    ...['archivedAt', 'createdAt', 'criticality', 'environment', 'id', 'inventoryNumber', 'name'],
    ...['responsible', 'status', 'statusChangedAt', 'type', 'updatedAt', 'version'],
  ];
  const DETAILS = [
    ...['addresses', 'createdBy', 'description', 'externalInventoryNumber', 'location'],
    ...['manufacturer', 'model', 'serialNumber', 'specs', 'tags'],
  ];
  const LIST_DETAILS = ['externalInventoryNumber', 'location', 'primaryAddress', 'tags'];
  const PERSON = ['firstName', 'lastName', 'userId'];
  const ADDRESS = ['kind', 'label', 'port', 'value'];
  const keys = (value: unknown) => Object.keys(value as object).sort();

  test('exactly the approved fields, in every answer', async () => {
    const workspaceId = await team();
    const place = await location(workspaceId, 'SECRET-PLACE');
    const label = await tag(workspaceId, 'SECRET-TAG');
    const { asset } = await addAsset(owner, workspaceId, {
      ...SECRETS,
      ...{ name: 'Visible', responsibleId: people.MEMBER.id },
      ...{ locationId: place.id, tagIds: [label.id] },
    });
    await changeAsset(owner, workspaceId, asset.id, {
      ...{ version: 1, name: 'Seen', model: 'SECRET-NEW', locationId: null, tagIds: [] },
    });
    await changeAsset(owner, workspaceId, asset.id, {
      ...{ version: 2, locationId: place.id, tagIds: [label.id], serialNumber: 'SECRET-2' },
    });

    for (const role of ROLES) {
      const reader = people[role];
      const mayView = role !== 'VIEWER';
      const single = await readAsset(reader, workspaceId, asset.id);
      const page = await findAssets(reader, workspaceId);
      const history = await activityOf(reader, workspaceId, asset.id);
      assert.deepEqual(keys(single), ['asset', 'details'], role);
      assert.deepEqual(keys(page), ['items', 'nextCursor'], role);
      assert.equal(page.items.length, 1);
      const [item] = page.items;
      for (const { asset: overview } of [single, item!]) {
        assert.deepEqual(keys(overview), OVERVIEW, role);
        assert.deepEqual(keys(overview.responsible), PERSON, role);
      }
      const everything = JSON.stringify([single, page, history]);
      assert.doesNotMatch(everything, /@example\.test/, `${role} sees no address of a person`);
      if (!mayView) {
        assert.equal(single.details, null);
        assert.equal(item!.details, null);
        assert.doesNotMatch(everything, /secret|192\.0\.2/i);
        // The change of the location is missing, and the technical fields have no names.
        assert.deepEqual(
          history.items.map(({ change }) => change),
          [
            { type: 'ASSET_UPDATED', fields: [], hasHiddenFields: true },
            { type: 'ASSET_UPDATED', fields: ['name'], hasHiddenFields: true },
            { type: 'ASSET_CREATED', assetType: 'SERVER' },
          ],
        );
        continue;
      }
      assert.deepEqual(keys(single.details), DETAILS, role);
      assert.deepEqual(keys(item!.details), LIST_DETAILS, role);
      assert.deepEqual(keys(single.details!.createdBy), [
        'firstName',
        'isMember',
        'lastName',
        'userId',
      ]);
      for (const reference of [
        single.details!.location,
        item!.details!.location,
        ...single.details!.tags,
        ...item!.details!.tags,
      ]) {
        assert.deepEqual(keys(reference), ['id', 'name'], role);
      }
      for (const address of [...single.details!.addresses, item!.details!.primaryAddress]) {
        assert.deepEqual(keys(address), ADDRESS, role);
      }
      assert.equal(single.details!.serialNumber, 'SECRET-2');
      assert.equal(history.items.length, 5);
    }
  });

  test('a viewer cannot find out technical details by searching, filtering or sorting', async () => {
    const workspaceId = await team();
    const place = await location(workspaceId, 'Room');
    const label = await tag(workspaceId, 'Tag');
    await addAsset(owner, workspaceId, {
      ...SECRETS,
      ...{ locationId: place.id, tagIds: [label.id] },
    });
    const { ADMIN: admin, VIEWER: viewer } = people;
    for (const text of ['SECRET-EXT-1', 'secret-maker', 'SECRET-MODEL', 'SECRET-SERIAL']) {
      assert.equal((await findAssets(admin, workspaceId, `search=${text}`)).items.length, 1, text);
      assert.equal((await findAssets(viewer, workspaceId, `search=${text}`)).items.length, 0, text);
    }
    assert.equal((await findAssets(viewer, workspaceId, 'search=192.0.2.77')).items.length, 0);
    assert.equal((await findAssets(viewer, workspaceId, 'search=server')).items.length, 1);
    for (const [name, value] of [
      ['location', place.id],
      ['location', randomUUID()],
      ['tag', label.id],
    ] as const) {
      const query = `?${name}=${value}`;
      assert.equal((await findAssets(admin, workspaceId, query.slice(1))).items.length < 2, true);
      await refused([403, 'PERMISSION_DENIED', name], viewer, workspaceId, 'GET', query);
    }
    await refused(
      [400, 'VALIDATION_ERROR', 'sort'],
      viewer,
      workspaceId,
      'GET',
      '?sort=serialNumber',
    );
  });

  test('errors about stored values reach only people who may change assets', async () => {
    const workspaceId = await team();
    await addAsset(owner, workspaceId, SECRETS);
    const { id } = (await addAsset(owner, workspaceId)).asset;
    for (const role of ['MEMBER', 'VIEWER'] as const) {
      const body = { version: 1, externalInventoryNumber: SECRETS.externalInventoryNumber };
      await refused([403, 'PERMISSION_DENIED'], people[role], workspaceId, 'PATCH', `/${id}`, body);
    }
  });
});

describe('searching', () => {
  test('finds each field, ignores case, and takes no character as a wildcard', async () => {
    const workspaceId = await team();
    const names = ['Web server', 'Übersicht Straße', '100% load', 'back_up', 'a\\b', "O'Brien"];
    for (const name of names) await addAsset(owner, workspaceId, { name });
    const { asset: full } = await addAsset(owner, workspaceId, {
      ...{ name: 'Database', externalInventoryNumber: 'inv-000123', serialNumber: 'SN 47' },
      addresses: [
        { kind: 'HOSTNAME', value: 'db.example.com' },
        { kind: 'HOSTNAME', value: 'db2.example.com' },
        { kind: 'MAC', value: '08-00-2B-01-02-03' },
        { kind: 'IP', value: '2001:DB8::1' },
      ],
    });
    const found = async (search: string) => {
      const query = `search=${encodeURIComponent(search)}`;
      return (await findAssets(owner, workspaceId, query)).items.map(({ asset }) => asset.name);
    };
    for (const [search, expected] of [
      ['WEB', ['Web server']],
      ['  web server ', ['Web server']],
      ['übersicht', ['Übersicht Straße']],
      ['U\u0308BERSICHT', ['Übersicht Straße']],
      ['%', ['100% load']],
      ['_', ['back_up']],
      ['\\', ['a\\b']],
      ["o'b", ["O'Brien"]],
      ['\'; DROP TABLE "Asset"; --', []],
      ['A-1', ['Web server']],
      ['a-0001', ['Web server']],
      [`A-${full.inventoryNumber}`, ['Database']],
      ['A-99999999999', []],
      ['INV-000123', ['Database']],
      ['000123', ['Database']],
      ['sn 47', ['Database']],
      // Two addresses match, and the asset still appears once.
      ['example.com', ['Database']],
      ['DB2.EXAMPLE', ['Database']],
      ['08-00-2b-01-02-03', ['Database']],
      ['0800.2b01.0203', ['Database']],
      ['2001:0db8:0:0:0:0:0:1', ['Database']],
      ['nothing like this', []],
    ] as [string, string[]][]) {
      assert.deepEqual(await found(search), expected, search);
    }
    assert.equal((await found('')).length, 7);
    assert.equal((await found('   ')).length, 7);
  });

  test('stays inside the workspace', async () => {
    const [first, second] = [await team(), await team()];
    await addAsset(owner, first, {
      name: 'First',
      addresses: [{ kind: 'IP', value: '192.0.2.1' }],
    });
    await addAsset(owner, second, {
      name: 'Other',
      addresses: [{ kind: 'IP', value: '192.0.2.1' }],
    });
    const { items } = await findAssets(owner, first, 'search=192.0.2.1');
    assert.deepEqual(
      items.map(({ asset }) => asset.name),
      ['First'],
    );
  });
});

test('the database reads only addresses of the workspace', async () => {
  const workspaceId = await team();
  const { ids } = pageOf(workspaceId, { search: '192.0.2.1' }, permissionsOf('OWNER'));
  const plan = await db.$transaction(async (tx) => {
    // With few rows, reading everything would be faster and the plan would say nothing.
    await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
    return tx.$queryRaw<{ 'QUERY PLAN': string }[]>`EXPLAIN ${ids}`;
  });
  const lines = plan.map((row) => row['QUERY PLAN']);
  const scan = lines.findIndex((line) => /Scan.* on "AssetAddress"/.test(line));
  assert.ok(scan >= 0, lines.join('\n'));
  // Directly, or by a bitmap whose index scan is on a later line.
  assert.match(lines.slice(scan).join('\n'), /Index Cond: .*"workspaceId" = /, lines.join('\n'));
});

describe('lists', () => {
  test('filters work alone and together', async () => {
    const workspaceId = await team();
    const building = await location(workspaceId, 'Building');
    const room = await location(workspaceId, 'Room', building.id);
    const [red, blue] = [await tag(workspaceId, 'Red'), await tag(workspaceId, 'Blue')];
    const { MEMBER: member } = people;
    await addAsset(owner, workspaceId, {
      ...{ name: 'a', type: 'SERVER', criticality: 'CRITICAL', environment: 'PRODUCTION' },
      ...{ responsibleId: member.id, locationId: room.id, tagIds: [red.id, blue.id] },
    });
    await addAsset(owner, workspaceId, {
      ...{
        name: 'b',
        type: 'LAPTOP',
        status: 'INACTIVE',
        locationId: building.id,
        tagIds: [red.id],
      },
    });
    await addAsset(owner, workspaceId, { name: 'c', type: 'WEBSITE', criticality: 'CRITICAL' });
    const { asset } = await addAsset(owner, workspaceId, { name: 'd', type: 'SERVER' });
    await archiveAsset(owner, workspaceId, asset.id, 1);
    for (const [query, expected] of [
      ['', 'abc'],
      ['type=SERVER', 'a'],
      ['type=SERVER&type=LAPTOP', 'ab'],
      ['category=HARDWARE', 'ab'],
      ['category=HARDWARE&type=WEBSITE', ''],
      ['status=INACTIVE', 'b'],
      ['criticality=CRITICAL', 'ac'],
      ['criticality=CRITICAL&type=SERVER', 'a'],
      ['environment=PRODUCTION', 'a'],
      [`responsible=${member.id.toUpperCase()}`, 'a'],
      ['responsible=NOBODY', 'bc'],
      [`responsible=${randomUUID()}`, ''],
      [`location=${building.id}`, 'ab'],
      [`location=${room.id}`, 'a'],
      [`tag=${red.id}`, 'ab'],
      [`tag=${red.id}&tag=${blue.id}`, 'a'],
      ['archived=true', 'd'],
      ['archived=false', 'abc'],
      ['archived=true&type=LAPTOP', ''],
      ['search=a', 'a'],
    ] as const) {
      const { items } = await findAssets(owner, workspaceId, query);
      assert.equal(items.map(({ asset }) => asset.name).join(''), expected, query);
    }
  });

  test('every order is complete and stable over all pages', async () => {
    const workspaceId = await team();
    const levels = ['LOW', 'CRITICAL', 'HIGH', 'MEDIUM'] as const;
    // Names and criticalities repeat, and number 10 must follow number 9.
    for (let index = 0; index < 13; index += 1) {
      await addAsset(owner, workspaceId, {
        ...{ name: `Name ${index % 3}`, criticality: levels[index % 4] },
      });
    }
    await db.asset.updateMany({
      where: { workspaceId, inventoryNumber: { lte: 6 } },
      data: { updatedAt: new Date('2026-01-01T00:00:00Z'), version: { increment: 1 } },
    });
    for (const sort of ['name', 'inventoryNumber', 'updatedAt', 'criticality']) {
      for (const direction of ['asc', 'desc']) {
        const query = `sort=${sort}&direction=${direction}`;
        const all = (await findAssets(owner, workspaceId, query)).items.map((item) => item.asset);
        assert.equal(all.length, 13);
        const paged: string[] = [];
        let cursor: string | null = '';
        while (cursor !== null) {
          const next: string = cursor && `&cursor=${cursor}`;
          const page = await findAssets(people.VIEWER, workspaceId, `${query}&limit=4${next}`);
          paged.push(...page.items.map(({ asset }) => asset.id));
          cursor = page.nextCursor;
        }
        assert.deepEqual(
          paged,
          all.map(({ id }) => id),
          query,
        );
        if (sort === 'inventoryNumber') {
          const numbers = all.map(({ inventoryNumber }) => inventoryNumber);
          const ascending = Array.from({ length: 13 }, (_, index) => index + 1);
          assert.deepEqual(numbers, direction === 'asc' ? ascending : ascending.reverse());
        }
        if (sort === 'criticality' && direction === 'asc') {
          assert.equal(all[0]?.criticality, 'CRITICAL');
          assert.equal(all.at(-1)?.criticality, 'LOW');
        }
      }
    }
    const exact = await findAssets(owner, workspaceId, 'limit=13');
    assert.equal(exact.nextCursor, null);
  });

  test('changes between two pages neither repeat nor hide other assets', async () => {
    const workspaceId = await team();
    const ids: string[] = [];
    for (const name of ['a', 'b', 'c', 'd', 'e']) {
      ids.push((await addAsset(owner, workspaceId, { name })).asset.id);
    }
    const first = await findAssets(owner, workspaceId, 'limit=2');
    // The last row that the cursor describes disappears, and another one appears before it.
    await archiveAsset(owner, workspaceId, ids[1]!, 1);
    await addAsset(owner, workspaceId, { name: 'aa' });
    const second = await findAssets(owner, workspaceId, `limit=3&cursor=${first.nextCursor}`);
    assert.deepEqual(
      second.items.map(({ asset }) => asset.name),
      ['c', 'd', 'e'],
    );
    assert.equal(second.nextCursor, null);
  });

  test('cursors of other lists are refused', async () => {
    const [workspaceId, other] = [await team(), await team()];
    for (let index = 0; index < 2; index += 1) await addAsset(owner, workspaceId);
    const { nextCursor } = await findAssets(owner, workspaceId, 'limit=1');
    for (const [workspace, query] of [
      [other, ''],
      [workspaceId, '&sort=updatedAt'],
      [workspaceId, '&type=SERVER'],
    ] as const) {
      await refused(
        [400, 'VALIDATION_ERROR', 'cursor'],
        ...([owner, workspace, 'GET', `?cursor=${nextCursor}${query}`] as const),
      );
    }
    await refused([400, 'VALIDATION_ERROR', 'cursor'], owner, workspaceId, 'GET', '?cursor=x');
  });

  test('cursors with a time that does not exist are refused', async () => {
    const workspaceId = await team();
    const { asset } = await addAsset(owner, workspaceId);
    await addAsset(owner, workspaceId);
    await changeAsset(owner, workspaceId, asset.id, { version: 1, name: 'Renamed' });
    const pages = {
      '?sort=updatedAt&limit=1': await findAssets(owner, workspaceId, 'sort=updatedAt&limit=1'),
      [`/${asset.id}/activity?limit=1`]: await activityOf(owner, workspaceId, asset.id, 'limit=1'),
    };
    for (const [path, { nextCursor }] of Object.entries(pages)) {
      const position = JSON.parse(
        Buffer.from(nextCursor ?? '', 'base64url').toString(),
      ) as string[];
      for (const time of ['0000-01-01T00:00:00.000Z', '2026-02-30T00:00:00.000Z']) {
        const forged = Buffer.from(JSON.stringify(position.with(1, time))).toString('base64url');
        await refused(
          [400, 'VALIDATION_ERROR', 'cursor'],
          ...([owner, workspaceId, 'GET', `${path}&cursor=${forged}`] as const),
        );
      }
    }
  });

  test('an empty workspace has an empty page', async () => {
    const workspaceId = await team();
    assert.deepEqual(await findAssets(owner, workspaceId), { items: [], nextCursor: null });
  });
});

describe('changing', () => {
  test('changes only what the request contains, with one version and one event of each kind', async () => {
    const workspaceId = await team();
    const { asset, details } = await addAsset(owner, workspaceId, SECRETS);
    const changed = await changeAsset(people.ADMIN, workspaceId, asset.id, {
      ...{ version: 1, name: 'New', description: null, status: 'MAINTENANCE', criticality: 'LOW' },
      ...{ responsibleId: people.MEMBER.id, specs: { memoryGb: 128 } },
    });
    assert.equal(changed.asset.version, 2);
    assert.notEqual(changed.asset.statusChangedAt, asset.statusChangedAt);
    assert.deepEqual(changed.details, {
      ...details,
      ...{ description: null, specs: { cpu: 'SECRET-CPU', memoryGb: 128 } },
    });
    const { items } = await activityOf(owner, workspaceId, asset.id);
    const changes = items
      .map(({ change }) => change)
      .filter(({ type }) => type !== 'ASSET_CREATED');
    const member = { userId: people.MEMBER.id, firstName: 'Alex', lastName: 'Morgan' };
    assert.deepEqual(
      changes.sort((a, b) => (a.type < b.type ? -1 : 1)),
      [
        { type: 'ASSET_CRITICALITY_CHANGED', previous: 'MEDIUM', criticality: 'LOW' },
        {
          ...{ type: 'ASSET_RESPONSIBLE_CHANGED', previous: null, reason: 'REQUESTED' },
          responsible: { isMember: true, ...member },
        },
        { type: 'ASSET_STATUS_CHANGED', previous: 'ACTIVE', status: 'MAINTENANCE' },
        {
          ...{ type: 'ASSET_UPDATED', hasHiddenFields: false },
          fields: ['name', 'description', 'specs'],
        },
      ],
    );
    assert.doesNotMatch(JSON.stringify(await eventsOf(workspaceId)), /SECRET|New/);
  });

  test('a request that changes nothing leaves everything as it is', async () => {
    const workspaceId = await team();
    const { asset } = await addAsset(owner, workspaceId, SECRETS);
    const before = await stateOf(workspaceId);
    for (const body of [
      {},
      SECRETS,
      { name: ' Server ', externalInventoryNumber: 'SECRET-EXT-1 ', specs: { osVersion: null } },
    ]) {
      const { asset: same } = await changeAsset(owner, workspaceId, asset.id, {
        version: 1,
        ...body,
      });
      assert.equal(same.version, 1);
    }
    assert.deepEqual(await stateOf(workspaceId), before);
  });

  test('invalid changes are refused completely', async () => {
    const workspaceId = await team();
    const { asset } = await addAsset(owner, workspaceId, SECRETS);
    const attempt = (expected: Parameters<typeof refused>[0], body: object) =>
      refused(expected, owner, workspaceId, 'PATCH', `/${asset.id}`, {
        ...{ version: 1, name: 'Never stored' },
        ...body,
      });
    await attempt([400, 'VALIDATION_ERROR', 'specs.memoryGb'], { specs: { memoryGb: -1 } });
    await attempt([400, 'VALIDATION_ERROR', 'specs.apiStyle'], { specs: { apiStyle: 'REST' } });
    await attempt([400, 'VALIDATION_ERROR', 'inventoryNumber'], { inventoryNumber: 7 });
    await attempt([409, 'ASSET_CHANGED'], { version: 2 });
    await attempt([409, 'MEMBER_CANNOT_RECEIVE_WORK'], { responsibleId: people.VIEWER.id });
    await attempt([404, 'MEMBER_NOT_FOUND'], { responsibleId: randomUUID() });
    await attempt([404, 'LOCATION_NOT_FOUND'], { locationId: randomUUID() });
    await attempt([404, 'TAG_NOT_FOUND'], { tagIds: [randomUUID()] });
    const same = [
      { kind: 'IP', value: '192.0.2.1' },
      { kind: 'IP', value: '192.0.2.1' },
    ];
    await attempt([400, 'VALIDATION_ERROR', 'addresses.1.value'], { addresses: same });
  });

  test('unknown assets and those of other workspaces look the same', async () => {
    const [workspaceId, other] = [await team(), await team()];
    const { asset } = await addAsset(owner, other);
    for (const id of [asset.id, randomUUID(), 'x']) {
      const expected: [number, string] = [404, 'ASSET_NOT_FOUND'];
      await refused(expected, owner, workspaceId, 'GET', `/${id}`);
      await refused(expected, owner, workspaceId, 'GET', `/${id}/activity`);
      await refused(expected, owner, workspaceId, 'PATCH', `/${id}`, { version: 1, name: 'x' });
      await refused(expected, owner, workspaceId, 'POST', `/${id}/archive`, { version: 1 });
      await refused(expected, owner, workspaceId, 'POST', `/${id}/restore`, { version: 1 });
    }
  });

  test('another type never loses a value without being told', async () => {
    const workspaceId = await team();
    const { asset, details } = await addAsset(owner, workspaceId, {
      ...{ manufacturer: 'Dell', specs: { memoryGb: 64, operatingSystem: 'Debian' } },
    });
    const path = `/${asset.id}`;
    const change = { version: 1, type: 'WEBSITE' };
    const lost = ['manufacturer', 'specs.memoryGb', 'specs.operatingSystem'];
    const refusal = await refused(
      [409, 'FIELDS_NOT_SUPPORTED', ...lost],
      ...([owner, workspaceId, 'PATCH', path, change] as const),
    );
    assert.doesNotMatch(JSON.stringify(refusal), /Dell|Debian/);
    // A type that has the same fields needs no confirmation.
    const similar = await changeAsset(owner, workspaceId, asset.id, { version: 1, type: 'LAPTOP' });
    assert.deepEqual(similar.details, details);
    const website = await changeAsset(owner, workspaceId, asset.id, {
      ...{ version: 2, type: 'WEBSITE', manufacturer: null },
      specs: { memoryGb: null, operatingSystem: null, software: 'nginx' },
    });
    assert.deepEqual(website.details?.specs, { software: 'nginx' });
    assert.equal(website.asset.version, 3);
  });

  test('stored specifications that are not known any more do not block other changes', async () => {
    const workspaceId = await team();
    const { asset } = await addAsset(owner, workspaceId, { specs: { memoryGb: 64 } });
    const stored = { memoryGb: 64, retiredField: 'x' };
    const where = { workspaceId_id: { workspaceId, id: asset.id } };
    await db.asset.update({ where, data: { specs: stored, version: { increment: 1 } } });
    const renamed = await changeAsset(owner, workspaceId, asset.id, { version: 2, name: 'New' });
    assert.deepEqual(renamed.details?.specs, { memoryGb: 64 });
    // Only somebody who edits the specifications writes them again.
    assert.deepEqual((await db.asset.findUniqueOrThrow({ where })).specs, stored);
    await changeAsset(owner, workspaceId, asset.id, { version: 3, specs: { memoryGb: 32 } });
    assert.deepEqual((await db.asset.findUniqueOrThrow({ where })).specs, { memoryGb: 32 });
  });

  test('a request with every field at its longest is accepted, and a huge one is not', async () => {
    const workspaceId = await team();
    const longest = {
      ...{ name: 'ä'.repeat(120), description: 'ä'.repeat(2000), manufacturer: 'ä'.repeat(100) },
      ...{ model: 'ä'.repeat(100), serialNumber: 'ä'.repeat(100) },
      addresses: Array.from({ length: 20 }, (_, index) => ({
        ...{ kind: 'URL', value: `https://example.com/${index}/${'a'.repeat(400)}` },
      })),
    };
    const { details } = await addAsset(owner, workspaceId, longest);
    assert.equal(details?.addresses.length, 20);
    const { status } = await assets(owner, workspaceId, 'POST', '', {
      ...{ id: randomUUID(), name: 'A', type: 'SERVER', description: 'x'.repeat(200_000) },
    });
    assert.equal(status, 413);
  });

  test('addresses that stay the same keep their rows', async () => {
    const workspaceId = await team();
    const [a, b, c] = ['a', 'b', 'c'].map((name) => ({
      ...{ kind: 'HOSTNAME', value: `${name}.example.com`, port: null, label: null },
    }));
    const { asset } = await addAsset(owner, workspaceId, { addresses: [a, b, c] });
    const rows = () =>
      db.assetAddress.findMany({
        where: { workspaceId, assetId: asset.id },
        orderBy: { position: 'asc' },
        select: { id: true, value: true },
      });
    const before = await rows();
    const changed = { ...b, label: 'Changed' };
    const { details } = await changeAsset(owner, workspaceId, asset.id, {
      ...{ version: 1, addresses: [a, changed, c] },
    });
    assert.deepEqual(details?.addresses, [a, changed, c]);
    const after = await rows();
    assert.deepEqual([after[0], after[2]], [before[0], before[2]]);
    // Both places are taken while they change.
    const swapped = await changeAsset(owner, workspaceId, asset.id, {
      ...{ version: 2, addresses: [c, changed, a] },
    });
    assert.deepEqual(swapped.details?.addresses, [c, changed, a]);
    assert.equal((await rows())[1]?.id, after[1]?.id);
    const none = await changeAsset(owner, workspaceId, asset.id, { version: 3, addresses: [] });
    assert.deepEqual(none.details?.addresses, []);
  });

  test('external numbers are unique in the workspace, without regard to case', async () => {
    const workspaceId = await team();
    const { asset } = await addAsset(owner, workspaceId, { externalInventoryNumber: '000123' });
    const other = await addAsset(owner, workspaceId, { externalInventoryNumber: '123' });
    assert.equal(other.details?.externalInventoryNumber, '123');
    await archiveAsset(owner, workspaceId, asset.id, 1);
    const taken: [number, string, string] = [
      ...([409, 'EXTERNAL_INVENTORY_NUMBER_TAKEN', 'externalInventoryNumber'] as const),
    ];
    const patch = [owner, workspaceId, 'PATCH', `/${other.asset.id}`] as const;
    await refused(taken, ...patch, { version: 1, externalInventoryNumber: ' 000123 ' });
    await refused(taken, owner, workspaceId, 'POST', '', {
      ...{ id: randomUUID(), name: 'A', type: 'SERVER', externalInventoryNumber: '000123' },
    });
    const change = { version: 1, externalInventoryNumber: 'Abc' };
    await changeAsset(owner, workspaceId, other.asset.id, change);
    // Only the spelling changes, which is still the same number.
    const spelled = await changeAsset(owner, workspaceId, other.asset.id, {
      ...{ version: 2, externalInventoryNumber: 'ABC' },
    });
    assert.equal(spelled.details?.externalInventoryNumber, 'ABC');
    const cleared = await changeAsset(owner, workspaceId, other.asset.id, {
      ...{ version: 3, externalInventoryNumber: null },
    });
    assert.equal(cleared.details?.externalInventoryNumber, null);
    await addAsset(owner, workspaceId, { externalInventoryNumber: 'abc' });
  });
});

describe('archiving', () => {
  test('keeps everything, blocks changes, and can be repeated', async () => {
    const workspaceId = await team();
    const created = await addAsset(owner, workspaceId, {
      ...{ ...SECRETS, status: 'INACTIVE', responsibleId: people.MEMBER.id },
    });
    const { id } = created.asset;
    await refused([409, 'ASSET_CHANGED'], owner, workspaceId, 'POST', `/${id}/archive`, {
      version: 7,
    });
    const archived = await archiveAsset(owner, workspaceId, id, 1);
    assert.ok(archived.asset.archivedAt);
    const { archivedAt, updatedAt, version } = archived.asset;
    assert.equal(version, 2);
    assert.deepEqual(archived, {
      ...{ asset: { ...created.asset, archivedAt, updatedAt, version }, details: created.details },
    });
    const state = await stateOf(workspaceId);
    // Neither the old nor the new version changes the answer.
    for (const seen of [1, 2]) {
      assert.deepEqual(await archiveAsset(owner, workspaceId, id, seen), archived);
    }
    assert.deepEqual(await stateOf(workspaceId), state);
    const change = { version: 2, name: 'x' };
    await refused([409, 'ASSET_ARCHIVED'], owner, workspaceId, 'PATCH', `/${id}`, change);
    await refused([409, 'ASSET_CHANGED'], owner, workspaceId, 'POST', `/${id}/restore`, {
      version: 1,
    });
    const restored = await restoreAsset(owner, workspaceId, id, 2);
    assert.deepEqual([restored.asset.archivedAt, restored.asset.version], [null, 3]);
    assert.equal(restored.asset.status, 'INACTIVE');
    assert.deepEqual(restored.details, created.details);
    assert.equal((await restoreAsset(owner, workspaceId, id, 2)).asset.version, 3);
    const { items } = await activityOf(people.VIEWER, workspaceId, id);
    assert.deepEqual(
      items.map(({ change: { type } }) => type),
      ['ASSET_RESTORED', 'ASSET_ARCHIVED', 'ASSET_CREATED'],
    );
  });
});

describe('the history', () => {
  test('has complete pages without gaps, also for events of the same time', async () => {
    const workspaceId = await team();
    const { asset } = await addAsset(owner, workspaceId);
    const place = await location(workspaceId, 'Room');
    for (let version = 1; version <= 4; version += 1) {
      await changeAsset(owner, workspaceId, asset.id, {
        ...{ version, name: `Name ${version}`, criticality: version % 2 ? 'HIGH' : 'LOW' },
        locationId: version % 2 ? place.id : null,
      });
    }
    for (const [reader, count] of [
      [owner, 13],
      [people.VIEWER, 9],
    ] as const) {
      const all = await activityOf(reader, workspaceId, asset.id);
      assert.equal(all.items.length, count);
      const paged: AssetActivityResponse['items'] = [];
      let cursor: string | null = '';
      while (cursor !== null) {
        const query: string = `limit=2${cursor && `&cursor=${cursor}`}`;
        const page = await activityOf(reader, workspaceId, asset.id, query);
        // A shorter page would show that something is hidden.
        assert.equal(page.items.length, page.nextCursor === null ? count % 2 || 2 : 2);
        paged.push(...page.items);
        cursor = page.nextCursor;
      }
      assert.deepEqual(paged, all.items);
    }
    const other = await addAsset(owner, workspaceId);
    const { nextCursor } = await activityOf(owner, workspaceId, asset.id, 'limit=1');
    const path = `/${other.asset.id}/activity?cursor=${nextCursor}`;
    await refused([400, 'VALIDATION_ERROR', 'cursor'], owner, workspaceId, 'GET', path);
  });
});

test('somebody whose role changes sees the history according to the new role', async () => {
  const workspaceId = await team();
  const { asset } = await addAsset(owner, workspaceId);
  await changeAsset(owner, workspaceId, asset.id, { version: 1, description: 'Text' });
  const first = async () =>
    (await activityOf(people.MEMBER, workspaceId, asset.id)).items[0]?.change;
  const updated = { type: 'ASSET_UPDATED' };
  assert.deepEqual(await first(), { ...updated, fields: ['description'], hasHiddenFields: false });
  await db.membership.update({
    where: { workspaceId_userId: { workspaceId, userId: people.MEMBER.id } },
    data: { role: 'VIEWER' },
  });
  assert.deepEqual(await first(), { ...updated, fields: [], hasHiddenFields: true });
});

test('the documentation describes requests, answers and conflicts', async () => {
  const document = (await (await fetch(`${running.baseUrl}/docs-json`)).json()) as {
    paths: Record<string, Record<string, Record<string, unknown>>>;
    components: { schemas: Record<string, { properties: object; required?: string[] }> };
  };
  const path = '/api/v1/workspaces/{workspaceId}/assets';
  const { get, post } = document.paths[path]!;
  assert.deepEqual(Object.keys(post!['responses'] as object).sort(), [
    ...['200', '201', '400', '401', '404', '409', '429', '500', '503'].toSpliced(4, 0, '403'),
  ]);
  const names = (get!['parameters'] as { name: string }[]).map(({ name }) => name);
  for (const name of ['search', 'type', 'sort', 'cursor', 'archived'])
    assert.ok(names.includes(name));
  const { AssetOverviewDto, AssetDetailsDto, CreateAssetDto } = document.components.schemas;
  const workspaceId = await team();
  const { asset, details } = await addAsset(owner, workspaceId);
  assert.deepEqual(Object.keys(AssetOverviewDto!.properties).sort(), Object.keys(asset).sort());
  assert.deepEqual(Object.keys(AssetDetailsDto!.properties).sort(), Object.keys(details!).sort());
  assert.deepEqual(CreateAssetDto!.required?.sort(), ['id', 'name', 'type']);
});
