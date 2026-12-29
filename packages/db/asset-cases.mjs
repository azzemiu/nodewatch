import assert from 'node:assert/strict';
import { before, test } from 'node:test';

/** @typedef {import('./constraint-cases.mjs').Database} Database */

const id = (/** @type {number} */ n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const [a, b, owner, member, viewer] = /** @type {[string, string, string, string, string]} */ (
  [1, 2, 10, 11, 12].map(id)
);
/** Two assets in workspace A and one in B. */
const [server, website, foreign] = /** @type {[string, string, string]} */ ([20, 21, 22].map(id));

/**
 * Registers the tests for the rules about assets. They need a disposable database with all
 * migrations, and write rows that they do not remove.
 *
 * @param {Database} db
 */
export function defineAssetTests(db) {
  let next = 100;
  const newId = () => id((next += 1));

  /** @param {string} sql @param {unknown[]} [values] */
  const rows = async (sql, values) =>
    /** @type {{ rows: Record<string, unknown>[] }} */ (await db.query(sql, values)).rows;

  /**
   * @param {string} table
   * @param {Record<string, unknown>} row
   */
  const insert = (table, row) => {
    const columns = Object.keys(row).map((name) => `"${name}"`);
    const values = Object.values(row);
    const places = values.map((_, index) => `$${index + 1}`);
    return db.query(`INSERT INTO "${table}" (${columns}) VALUES (${places})`, values);
  };

  /** @param {Record<string, unknown>} [changes] */
  const asset = (changes = {}) =>
    insert('Asset', {
      ...{ workspaceId: a, id: newId(), inventoryNumber: (next += 1), name: 'X', type: 'SERVER' },
      ...changes,
    });
  /** @param {Record<string, unknown>} changes */
  const change = (changes, target = server) => {
    const sets = Object.keys(changes).map((name, index) => `"${name}" = $${index + 2}`);
    return db.query(`UPDATE "Asset" SET ${[...sets, 'version = version + 1']} WHERE id = $1`, [
      target,
      ...Object.values(changes),
    ]);
  };
  /** @param {string} kind @param {string} value @param {Record<string, unknown>} [changes] */
  const address = (kind, value, changes = {}) =>
    insert('AssetAddress', {
      ...{ workspaceId: a, id: newId(), assetId: server, kind, value, position: 0 },
      ...changes,
    });
  /** @param {string} name @param {string | null} [parentId] */
  const location = async (name, parentId = null, workspaceId = a) => {
    const created = newId();
    const nameKey = name.toLowerCase();
    await insert('Location', { workspaceId, id: created, parentId, name, nameKey });
    return created;
  };
  /** @param {string} type @param {string} sourceId @param {string} targetId */
  const relate = (type, sourceId, targetId, workspaceId = a) =>
    insert('AssetRelationship', {
      ...{ workspaceId, id: newId(), type, sourceId, targetId, createdById: owner },
    });
  /** @param {string} constraint */
  const refusedBy = (constraint) => ({ constraint });

  before(async () => {
    await db.exec(`
      INSERT INTO "Workspace" (id, name) VALUES ('${a}', 'A'), ('${b}', 'B');
      INSERT INTO "User" (id, email, "firstName", "lastName") VALUES
        ('${owner}', 'o@example.test', 'O', 'O'), ('${member}', 'm@example.test', 'M', 'M'),
        ('${viewer}', 'v@example.test', 'V', 'V');
      INSERT INTO "Membership" ("workspaceId", "userId", role) VALUES
        ('${a}', '${owner}', 'OWNER'), ('${b}', '${owner}', 'OWNER'),
        ('${a}', '${member}', 'MEMBER'), ('${a}', '${viewer}', 'VIEWER');
      INSERT INTO "WorkspaceCounter" VALUES ('${a}', 100000), ('${b}', 100000);`);
    await asset({ id: server, inventoryNumber: 1 });
    await asset({ id: website, inventoryNumber: 2, type: 'WEBSITE' });
    await asset({ id: foreign, workspaceId: b, inventoryNumber: 1 });
  });

  test('a name and a type are enough, and everything else has a default', async () => {
    const [row] = await rows('SELECT * FROM "Asset" WHERE id = $1', [server]);
    const { createdAt, updatedAt, statusChangedAt, ...rest } = row ?? {};
    assert.ok(createdAt && updatedAt && statusChangedAt);
    assert.deepEqual(rest, {
      ...{ workspaceId: a, id: server, inventoryNumber: 1, name: 'X', type: 'SERVER' },
      ...{ externalInventoryNumber: null, externalInventoryKey: null },
      ...{ description: null, status: 'ACTIVE', criticality: 'MEDIUM', environment: null },
      ...{ ownerId: null, locationId: null, manufacturer: null, model: null, serialNumber: null },
      ...{ specs: {}, specsVersion: 1, version: 1, createdById: null, archivedAt: null },
    });
  });

  test('unknown values of fixed lists are refused', async () => {
    for (const [column, value] of [
      ['type', 'COMPUTER'],
      ['status', 'ARCHIVED'],
      ['criticality', 'URGENT'],
      ['environment', 'QA'],
    ]) {
      await assert.rejects(change({ [String(column)]: value }), { code: '22P02' });
    }
  });

  test('texts are trimmed, limited and never empty', async () => {
    for (const name of ['', ' X', 'X ', 'a\nb', 'x'.repeat(121)]) {
      await assert.rejects(change({ name }), refusedBy('asset_name_valid'));
    }
    for (const changes of [
      { description: '' },
      { description: 'x'.repeat(2001) },
      { manufacturer: ' x' },
      { model: 'x'.repeat(101) },
      { serialNumber: '' },
    ]) {
      await assert.rejects(change(changes), refusedBy('asset_texts_valid'));
    }
    await change({ name: 'ü'.repeat(120), description: 'a\nb', serialNumber: 'x'.repeat(100) });
  });

  test('an external number is optional, checked, and never without its key', async () => {
    const rule = refusedBy('asset_external_number_valid');
    /** @param {unknown} number @param {unknown} key */
    const set = (number, key, target = server) =>
      change({ externalInventoryNumber: number, externalInventoryKey: key }, target);
    for (const [number, key] of [
      ['INV-1', null],
      [null, 'inv-1'],
      ['INV-1', ''],
      ['INV-1', 'INV-1'],
      ['INV-1', ' inv-1'],
      ['', 'x'],
      [' INV-1', 'inv-1'],
      ['INV\t1', 'inv 1'],
      ['x'.repeat(101), 'x'],
    ]) {
      await assert.rejects(set(number, key), rule, `${number} with ${key}`);
    }
    await set('0'.repeat(100), '0'.repeat(100));
    await set('00123', '00123');
    const read = `SELECT "externalInventoryNumber" AS n FROM "Asset" WHERE id = $1`;
    assert.deepEqual(await rows(read, [server]), [{ n: '00123' }]);
  });

  test('an external number exists once in a workspace, also among archived assets', async () => {
    const taken = { code: '23505' };
    const [first, second, third] = /** @type {[string, string, string]} */ ([
      newId(),
      newId(),
      newId(),
    ]);
    const number = (written = 'INV-001') => ({
      externalInventoryNumber: written,
      externalInventoryKey: 'inv-001',
    });
    await asset({ id: first, ...number() });
    // Several assets have none.
    for (const created of [second, third]) await asset({ id: created });
    await assert.rejects(change(number('inv-001'), second), taken);
    await assert.rejects(asset(number('Inv-001')), taken);
    await asset({ workspaceId: b, ...number() });

    const original = await rows(
      'SELECT "externalInventoryNumber" AS n FROM "Asset" WHERE id = $1',
      [first],
    );
    await change({ archivedAt: new Date() }, first);
    await assert.rejects(change(number(), second), taken);
    await change({ archivedAt: null }, first);
    const restored = await rows(
      'SELECT "externalInventoryNumber" AS n FROM "Asset" WHERE id = $1',
      [first],
    );
    assert.deepEqual(restored, original);

    await change({ externalInventoryNumber: null, externalInventoryKey: null }, first);
    await change(number(), second);
  });

  test('specifications are an object of limited size', async () => {
    for (const specs of ['[]', '"x"', 'null', JSON.stringify({ cpu: 'x'.repeat(8200) })]) {
      await assert.rejects(change({ specs }), refusedBy('asset_specs_valid'));
    }
    await change({ specs: '{"cpu":"Xeon"}' });
  });

  test('no reference leads to another workspace', async () => {
    const place = await location('Elsewhere', null, b);
    const tag = newId();
    await insert('Tag', { workspaceId: b, id: tag, name: 'T', nameKey: 't' });
    for (const attempt of [
      () => change({ locationId: place }),
      () => location('Below', place),
      () => change({ ownerId: member }, foreign),
      () => address('IP', '10.0.0.1', { assetId: foreign }),
      () => insert('AssetTag', { workspaceId: a, assetId: server, tagId: tag }),
      () => insert('AssetTag', { workspaceId: b, assetId: server, tagId: tag }),
      () => relate('DEPENDS_ON', server, foreign),
      () => relate('DEPENDS_ON', foreign, server),
      () => relate('RUNS_ON', server, foreign, b),
      () => asset({ workspaceId: id(99) }),
    ]) {
      // An asset of an unknown workspace fails even earlier, because it has no counter.
      await assert.rejects(attempt, (/** @type {{ code: string }} */ { code }) =>
        ['23503', '23514'].includes(code),
      );
    }
  });

  test('only people who can work are responsible', async () => {
    await assert.rejects(change({ ownerId: viewer }), refusedBy('asset_owner_can_work'));
    await assert.rejects(change({ ownerId: id(98) }), { code: '23503' });
    for (const person of [owner, member]) await change({ ownerId: person });
    // The membership cannot end while somebody is responsible, so no reference gets lost.
    await assert.rejects(db.query('DELETE FROM "Membership" WHERE "userId" = $1', [member]), {
      code: '23503',
    });
    await change({ ownerId: null });
  });

  test('a number is unique in its workspace, never changes and comes from the counter', async () => {
    await assert.rejects(asset({ inventoryNumber: 1 }), { code: '23505' });
    await assert.rejects(change({ inventoryNumber: 3 }), refusedBy('asset_number_stable'));
    await assert.rejects(asset({ inventoryNumber: 100_001 }), refusedBy('asset_number_stable'));
    await assert.rejects(asset({ inventoryNumber: 0 }), refusedBy('asset_counts_valid'));
    const numbers = 'SELECT "inventoryNumber" AS n FROM "Asset" WHERE id = ANY($1) ORDER BY id';
    const both = `{${server},${foreign}}`;
    assert.deepEqual(await rows(numbers, [both]), [{ n: 1 }, { n: 1 }]);
    await assert.rejects(
      db.query('UPDATE "WorkspaceCounter" SET "lastInventoryNumber" = 5'),
      refusedBy('workspace_counter_only_grows'),
    );
    await assert.rejects(
      db.query('DELETE FROM "WorkspaceCounter"'),
      refusedBy('workspace_counter_stays'),
    );
  });

  test('every change adds 1 to the version', async () => {
    for (const version of ['version', 'version + 2', 'version - 1']) {
      await assert.rejects(
        db.query(`UPDATE "Asset" SET name = 'Y', version = ${version} WHERE id = $1`, [server]),
        refusedBy('asset_version_counts'),
      );
    }
  });

  test('archiving and restoring keep everything else, and the number', async () => {
    await change({ status: 'RETIRED', criticality: 'HIGH' }, website);
    /** @returns {Promise<Record<string, unknown>>} */
    const read = async () => {
      const [row] = await rows('SELECT * FROM "Asset" WHERE id = $1', [website]);
      return { ...row, version: 0 };
    };
    const original = await read();
    await change({ archivedAt: new Date() }, website);
    assert.notEqual((await read())['archivedAt'], null);
    await assert.rejects(asset({ inventoryNumber: 2 }), { code: '23505' });
    await change({ archivedAt: null }, website);
    assert.deepEqual(await read(), original);
  });

  test('only the canonical form of an address is accepted', async () => {
    /** @type {[string, string[], string[]][]} */
    const cases = [
      [
        'IP',
        ['10.0.0.1', '2001:db8::1', '::ffff:192.0.2.1'],
        ['2001:DB8::1', '10.0.0.1/24', 'fe80::1%eth0', '010.0.0.1', 'x', ''],
      ],
      ['MAC', ['08:00:2b:01:02:03'], ['08:00:2B:01:02:03', '08-00-2b-01-02-03', '08:00']],
      [
        'HOSTNAME',
        ['server', 'srv_1.example.test', `${'x'.repeat(63)}.test`],
        ['Server', 'a..b', '-a', 'a-', 'a b', '', 'x'.repeat(64), 'a.'.repeat(130) + 'a'],
      ],
      [
        'URL',
        ['https://example.test/', 'http://example.test:8080/a?b=c@d'],
        ['https://u:p@example.test/', 'ftp://example.test/', 'https://example.test/a b', 'x'],
      ],
    ];
    let position = 0;
    for (const [kind, valid, invalid] of cases) {
      for (const value of invalid) {
        await assert.rejects(address(kind, value), refusedBy('asset_address_valid'), value);
      }
      for (const value of valid) await address(kind, value, { position: position++ });
    }
    await assert.rejects(address('URL', `https://example.test/${'x'.repeat(1990)}`), {
      constraint: 'asset_address_valid',
    });
  });

  test('an asset has several addresses, 20 at most, and none twice', async () => {
    const at = (/** @type {number} */ position, changes = {}) =>
      address('IP', '10.0.0.1', { assetId: website, position, ...changes });
    await at(0);
    await at(1, { port: 22 });
    await at(2, { port: 443, label: 'Web' });
    await assert.rejects(at(3), refusedBy('one_address_without_port'));
    await assert.rejects(at(3, { port: 22 }), { code: '23505' });
    await assert.rejects(at(0, { port: 80 }), { code: '23505' });
    const details = refusedBy('asset_address_details_valid');
    await assert.rejects(at(20, { port: 80 }), details);
    await assert.rejects(at(-1, { port: 80 }), details);
    await assert.rejects(at(3, { port: 70_000 }), details);
    await assert.rejects(at(3, { port: 80, label: '' }), details);
    await assert.rejects(
      address('URL', 'https://a.test/', { assetId: website, position: 3, port: 1 }),
      details,
    );
    // Private networks repeat, so another asset may have the same address.
    await address('IP', '10.0.0.1', { workspaceId: b, assetId: foreign });
  });

  test('locations form a tree of 6 levels without circles', async () => {
    const levels = [await location('L1')];
    for (const name of ['L2', 'L3', 'L4', 'L5', 'L6']) {
      levels.push(await location(name, levels.at(-1)));
    }
    const [l1, l2, l3, l4, , l6] = levels;
    await assert.rejects(location('L7', l6), refusedBy('location_max_depth'));
    const move = (/** @type {unknown} */ from, /** @type {unknown} */ to) =>
      db.query('UPDATE "Location" SET "parentId" = $2 WHERE id = $1', [from, to]);
    for (const target of [l1, l2, l6]) {
      await assert.rejects(move(l1, target), refusedBy('location_no_cycle'));
    }
    const self = newId();
    await assert.rejects(
      insert('Location', { workspaceId: a, id: self, parentId: self, name: 'S', nameKey: 's' }),
      refusedBy('location_no_cycle'),
    );
    // Moving counts the levels below as well.
    const other = await location('Other');
    await move(l2, other);
    await assert.rejects(move(other, l1), refusedBy('location_max_depth'));
    await move(l4, null);
    await move(l3, l6);
    // Nothing below disappears without a decision.
    await assert.rejects(db.query('DELETE FROM "Location" WHERE id = $1', [l4]), {
      code: '23503',
    });
  });

  test('a location with assets, also archived ones, cannot be deleted', async () => {
    const place = await location('Store');
    await change({ locationId: place, archivedAt: new Date() }, website);
    const remove = () => db.query('DELETE FROM "Location" WHERE id = $1', [place]);
    await assert.rejects(remove(), { code: '23503' });
    await change({ locationId: null, archivedAt: null }, website);
    await remove();
  });

  test('names of locations are unique at one place, and those of tags in the workspace', async () => {
    const parent = await location('Office');
    await location('Room', parent);
    await location('Room');
    await assert.rejects(location('ROOM', parent), { code: '23505' });
    await assert.rejects(location('room'), refusedBy('one_root_location_name'));
    await location('Room', null, b);

    const tag = (/** @type {string} */ name, nameKey = name.toLowerCase(), workspaceId = a) =>
      insert('Tag', { workspaceId, id: newId(), name, nameKey });
    await tag('Printer');
    await tag('Printer', 'printer', b);
    await assert.rejects(tag('PRINTER'), { code: '23505' });
    await assert.rejects(tag('Mixed', 'Mixed'), refusedBy('tag_name_valid'));
    await assert.rejects(tag('x'.repeat(41)), refusedBy('tag_name_valid'));
    await assert.rejects(tag('a\tb'), refusedBy('tag_name_valid'));
  });

  test('a tag is given once, and stays until it is taken from every asset', async () => {
    const tag = newId();
    await insert('Tag', { workspaceId: a, id: tag, name: 'Once', nameKey: 'once' });
    const link = { workspaceId: a, assetId: server, tagId: tag };
    await insert('AssetTag', link);
    await assert.rejects(insert('AssetTag', link), { code: '23505' });
    const remove = () => db.query('DELETE FROM "Tag" WHERE id = $1', [tag]);
    await assert.rejects(remove(), { code: '23503' });
    await db.query('DELETE FROM "AssetTag" WHERE "tagId" = $1', [tag]);
    await remove();
  });

  test('a relationship exists once, and never with the asset itself', async () => {
    const valid = refusedBy('asset_relationship_valid');
    await relate('DEPENDS_ON', server, website);
    await assert.rejects(relate('DEPENDS_ON', server, website), { code: '23505' });
    await assert.rejects(relate('DEPENDS_ON', server, server), valid);
    await assert.rejects(relate('DEPENDS_ON', server, id(97)), { code: '23503' });
    await relate('CONNECTED_TO', server, website);
    // The other direction would be the same connection.
    await assert.rejects(relate('CONNECTED_TO', website, server), valid);
    // An asset with relationships cannot disappear.
    await assert.rejects(db.query('DELETE FROM "Asset" WHERE id = $1', [website]), {
      code: '23503',
    });
  });

  test('circles are possible for dependencies and networks only', async () => {
    const [x, y, z] = /** @type {[string, string, string]} */ ([newId(), newId(), newId()]);
    for (const created of [x, y, z]) await asset({ id: created });
    for (const type of ['DEPENDS_ON', 'RUNS_ON', 'PART_OF']) {
      await relate(type, x, y);
      await relate(type, y, z);
    }
    const circle = refusedBy('asset_relationship_no_cycle');
    for (const type of ['RUNS_ON', 'PART_OF']) {
      await assert.rejects(relate(type, z, x), circle);
      await assert.rejects(relate(type, y, x), circle);
      // Two ways to the same asset are no circle.
      await relate(type, x, z);
    }
    await relate('DEPENDS_ON', z, x);
    for (const [from, to] of [
      [x, y],
      [y, z],
      [x, z],
    ]) {
      await relate('CONNECTED_TO', String(from), String(to));
    }
  });

  test('deleting and restoring a workspace leaves its assets as they are', async () => {
    const read = () => rows('SELECT * FROM "Asset" WHERE "workspaceId" = $1 ORDER BY id', [a]);
    const original = await read();
    await db.query('UPDATE "Workspace" SET "deletedAt" = now() WHERE id = $1', [a]);
    assert.deepEqual(await read(), original);
    await db.query('UPDATE "Workspace" SET "deletedAt" = NULL WHERE id = $1', [a]);
    await assert.rejects(db.query('DELETE FROM "Workspace" WHERE id = $1', [a]));
  });

  test('the history of an asset outlives its content and cannot be changed', async () => {
    const event = newId();
    await insert('WorkspaceEvent', {
      ...{ workspaceId: a, id: event, type: 'ASSET_UPDATED', actorId: owner },
      ...{ targetType: 'ASSET', targetId: server, metadata: '{"fields":["name"]}' },
    });
    for (const sql of [
      'DELETE FROM "WorkspaceEvent" WHERE id = $1',
      `UPDATE "WorkspaceEvent" SET metadata = '{}' WHERE id = $1`,
    ]) {
      await assert.rejects(db.query(sql, [event]), refusedBy('workspace_event_append_only'));
    }
  });
}
