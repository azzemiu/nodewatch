import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { defineAssetTests } from './asset-cases.mjs';
import {
  createDatabaseClient,
  isTransactionConflict,
  isUniqueViolation,
  lockWorkspaceStructure,
  reserveInventoryNumbers,
} from './dist/index.js';
import { runPrisma, TestServer } from './dist/testing.js';
import { findBehaviorProblems, findDefinitionProblems } from './scripts/constraints.mjs';

/** @typedef {import('./dist/index.js').DatabaseClient} DatabaseClient */
/** @typedef {import('./dist/index.js').DatabaseTransaction} DatabaseTransaction */

const FOUNDATION = '20261229090000_asset_foundation';
const EXTERNAL_NUMBER = '20261229150000_external_inventory_number';
const EXTERNAL_INDEX = 'Asset_workspaceId_externalInventoryKey_key';

/** @type {TestServer} */
let server;
before(async () => {
  server = await TestServer.start();
});
after(() => server.stop());

/** @param {string} url */
async function open(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
}

describe('asset rules on PostgreSQL', () => {
  /** @type {pg.Client} */
  let client;
  before(async () => {
    client = await open(await server.createDatabase());
  });
  after(() => client.end());

  defineAssetTests({
    query: (sql, values) => client.query(sql, values),
    exec: (sql) => client.query(sql),
  });
});

/**
 * A database as it was before a migration. Prisma can continue with it.
 *
 * @param {string} next
 */
async function migrateUntil(next) {
  const url = await server.createDatabase({ migrate: false });
  const client = await open(url);
  const directory = new URL('./prisma/migrations/', import.meta.url);
  const older = (await readdir(directory)).filter((n) => /^\d/.test(n) && n < next).sort();
  assert.ok(older.length > 0);
  for (const name of older) {
    await client.query(await readFile(new URL(`${name}/migration.sql`, directory), 'utf8'));
  }
  // Resolving them one after another takes much longer, and the table has the same rows after it.
  await client.query(`CREATE TABLE _prisma_migrations (
    id VARCHAR(36) PRIMARY KEY, checksum VARCHAR(64) NOT NULL, finished_at TIMESTAMPTZ,
    migration_name VARCHAR(255) NOT NULL, logs TEXT, rolled_back_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(), applied_steps_count INTEGER NOT NULL DEFAULT 0)`);
  for (const name of older) {
    await client.query(
      `INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count)
       SELECT gen_random_uuid()::text, encode(sha256($1::bytea), 'hex'), now(), $2, 1`,
      [await readFile(new URL(`${name}/migration.sql`, directory)), name],
    );
  }
  return { url, client };
}

describe('a database from before the asset foundation', () => {
  const [a, b, empty, owner] = [1, 2, 3, 9].map((n) => `00000000-0000-4000-8000-00000000000${n}`);

  /** Applies the older migrations and adds rows as they could exist before this change. */
  async function prepare(extra = '') {
    const { url, client } = await migrateUntil(FOUNDATION);
    await client.query(`BEGIN;
      INSERT INTO "User" (id, email, "firstName", "lastName") VALUES ('${owner}', 'o@example.test', 'O', 'O');
      INSERT INTO "Workspace" (id, name) VALUES ('${a}', 'A'), ('${b}', 'B'), ('${empty}', 'C');
      INSERT INTO "Membership" ("workspaceId", "userId", role)
        SELECT id, '${owner}', 'OWNER' FROM "Workspace";
      INSERT INTO "Asset" ("workspaceId", id, name, kind, "ownerId") VALUES
        ('${a}', gen_random_uuid(), 'D', 'SERVER', '${owner}'),
        ('${a}', gen_random_uuid(), 'B', 'COMPUTER', NULL),
        ('${a}', gen_random_uuid(), 'C', 'NETWORK_DEVICE', NULL),
        ('${a}', gen_random_uuid(), 'A', 'SERVICE', '${owner}'),
        ('${b}', gen_random_uuid(), 'A', 'SERVICE', NULL);
      INSERT INTO "Monitor" ("workspaceId", "assetId", url)
        SELECT "workspaceId", id, 'https://a.test' FROM "Asset" WHERE name = 'A';
      INSERT INTO "Incident" ("workspaceId", "assetId", id, title)
        SELECT "workspaceId", "assetId", gen_random_uuid(), 'Down' FROM "Monitor";
      INSERT INTO "Task" ("workspaceId", id, title, "assetId", "assigneeId")
        SELECT "workspaceId", gen_random_uuid(), 'Task ' || name, id, '${owner}' FROM "Asset";
      ${extra}
      COMMIT`);
    return { url, client };
  }

  const relations = `
    SELECT a."workspaceId", a.id, a.name, a."ownerId", m.url, i.title AS incident, t.title AS task
    FROM "Asset" a
    LEFT JOIN "Monitor" m ON m."workspaceId" = a."workspaceId" AND m."assetId" = a.id
    LEFT JOIN "Incident" i ON i."workspaceId" = a."workspaceId" AND i."assetId" = a.id
    LEFT JOIN "Task" t ON t."workspaceId" = a."workspaceId" AND t."assetId" = a.id
    ORDER BY a."workspaceId", a.name`;

  test('keeps every row and relation, and numbers the assets', async () => {
    const { url, client } = await prepare();
    try {
      const { rows: original } = await client.query(relations);
      assert.equal(original.length, 5);
      await runPrisma(url, 'migrate', 'deploy');
      assert.deepEqual((await client.query(relations)).rows, original);

      const { rows } = await client.query(
        `SELECT "workspaceId" AS w, name, type::text, "inventoryNumber" AS n, version, status::text,
                criticality::text, "createdById", "createdAt" = "updatedAt" AS "sameDates"
         FROM "Asset" ORDER BY 1, 4`,
      );
      const common = { version: 1, status: 'ACTIVE', criticality: 'MEDIUM', createdById: null };
      assert.deepEqual(
        rows,
        [
          { w: a, name: 'A', type: 'OTHER_SERVICE', n: 1 },
          { w: a, name: 'B', type: 'OTHER_HARDWARE', n: 2 },
          { w: a, name: 'C', type: 'OTHER_HARDWARE', n: 3 },
          { w: a, name: 'D', type: 'SERVER', n: 4 },
          { w: b, name: 'A', type: 'OTHER_SERVICE', n: 1 },
        ].map((row) => ({ ...row, ...common, sameDates: true })),
      );
      const { rows: counters } = await client.query('SELECT * FROM "WorkspaceCounter" ORDER BY 1');
      assert.deepEqual(counters, [
        { workspaceId: a, lastInventoryNumber: 4 },
        { workspaceId: b, lastInventoryNumber: 1 },
      ]);
      // No history is invented.
      assert.equal((await client.query('SELECT 1 FROM "WorkspaceEvent"')).rowCount, 0);

      const diff = ['migrate', 'diff', '--from-config-datasource', '--exit-code'];
      await runPrisma(url, ...diff, '--to-schema', 'prisma/schema.prisma');
      assert.deepEqual(await findDefinitionProblems(client), []);
      assert.deepEqual(await findBehaviorProblems(client), []);
      assert.match(await runPrisma(url, 'migrate', 'deploy'), /No pending migrations/);
    } finally {
      await client.end();
    }
  });

  test('tells the general kinds before the migration, as the operations guide shows', async () => {
    const { client } = await prepare();
    try {
      const guide = new URL('../../docs/database-operations.md', import.meta.url);
      const sql = /```sql\r?\n(SELECT[^`]*?AssetKind[^`]*?)```/.exec(
        await readFile(guide, 'utf8'),
      )?.[1];
      assert.ok(sql, 'the guide contains the query');
      const { rows } = await client.query(sql);
      assert.deepEqual(
        rows.map(({ workspaceId, name, kind }) => [workspaceId, name, kind]),
        [
          [a, 'B', 'COMPUTER'],
          [a, 'C', 'NETWORK_DEVICE'],
        ],
      );
    } finally {
      await client.end();
    }
  });

  test('stays as it is when a name breaks the new rules', async () => {
    const invalid = `INSERT INTO "Asset" VALUES ('${a}', gen_random_uuid(), ' E', 'SERVER', NULL);`;
    const { url, client } = await prepare(invalid);
    try {
      const all = 'SELECT * FROM "Asset" ORDER BY id';
      const { rows: original } = await client.query(all);
      await assert.rejects(runPrisma(url, 'migrate', 'deploy'), /Some asset names/);
      assert.deepEqual((await client.query(all)).rows, original);
      await client.query(`UPDATE "Asset" SET name = btrim(name)`);
      await runPrisma(url, 'migrate', 'resolve', '--rolled-back', FOUNDATION);
      await runPrisma(url, 'migrate', 'deploy');
      const { rows } = await client.query('SELECT count(*)::int AS n FROM "Asset"');
      assert.equal(rows[0].n, 6);
    } finally {
      await client.end();
    }
  });
});

test('assets from before the external number keep everything and have none', async () => {
  const { url, client } = await migrateUntil(EXTERNAL_NUMBER);
  try {
    const [workspace, owner] = [randomUUID(), randomUUID()];
    await client.query(`BEGIN;
      INSERT INTO "User" (id, email, "firstName", "lastName") VALUES ('${owner}', 'o@example.test', 'O', 'O');
      INSERT INTO "Workspace" (id, name) VALUES ('${workspace}', 'A');
      INSERT INTO "Membership" ("workspaceId", "userId", role) VALUES ('${workspace}', '${owner}', 'OWNER');
      INSERT INTO "WorkspaceCounter" VALUES ('${workspace}', 3);
      INSERT INTO "Asset" ("workspaceId", id, "inventoryNumber", name, type, "serialNumber", "archivedAt")
        SELECT '${workspace}', gen_random_uuid(), n, 'Asset ' || n, 'SERVER', 'S' || n,
          CASE WHEN n = 3 THEN now() END
        FROM generate_series(1, 3) n;
      COMMIT`);
    const read = async () =>
      (await client.query('SELECT to_jsonb(a) AS asset FROM "Asset" a ORDER BY "inventoryNumber"'))
        .rows;
    const original = await read();
    await runPrisma(url, 'migrate', 'deploy');
    const none = { externalInventoryNumber: null, externalInventoryKey: null };
    assert.deepEqual(
      await read(),
      original.map(({ asset }) => ({ asset: { ...asset, ...none } })),
    );
    assert.deepEqual(await findDefinitionProblems(client), []);
    assert.deepEqual(await findBehaviorProblems(client), []);
    // Prisma itself notices when the index is lost.
    await client.query(`DROP INDEX "${EXTERNAL_INDEX}"`);
    const diff = ['migrate', 'diff', '--from-config-datasource', '--exit-code'];
    await assert.rejects(runPrisma(url, ...diff, '--to-schema', 'prisma/schema.prisma'));
  } finally {
    await client.end();
  }
});

describe('several connections', () => {
  /** @type {DatabaseClient} */
  let db;
  const actor = randomUUID();
  let conflicts = 0;

  before(async () => {
    db = createDatabaseClient({
      connectionString: await server.createDatabase(),
      ...{ poolMax: 20, connectionTimeoutMs: 10_000, idleTimeoutMs: 10_000 },
      ...{ statementTimeoutMs: 20_000, onConnectionError: () => {} },
    });
    const person = { id: actor, email: 'o@example.test', firstName: 'O', lastName: 'O' };
    await db.user.create({ data: person });
  });
  after(() => db.$disconnect());

  /** @param {string[]} [members] */
  async function workspace(members = []) {
    const id = randomUUID();
    await db.$transaction(async (tx) => {
      await tx.workspace.create({ data: { id, name: 'Race' } });
      await tx.membership.create({ data: { workspaceId: id, userId: actor, role: 'OWNER' } });
      for (const userId of members) {
        const email = `${userId}@example.test`;
        await tx.user.create({ data: { id: userId, email, firstName: 'M', lastName: 'M' } });
        await tx.membership.create({ data: { workspaceId: id, userId, role: 'MEMBER' } });
      }
    });
    return id;
  }

  /**
   * Repeats a transaction after a deadlock, as `DatabaseService.transaction` of the API does.
   *
   * @template Result
   * @param {(tx: DatabaseTransaction) => Promise<Result>} work
   * @returns {Promise<Result>}
   */
  async function transaction(work) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await db.$transaction(work, { maxWait: 20_000, timeout: 20_000 });
      } catch (error) {
        if (!isTransactionConflict(error) || attempt === 5) throw error;
        conflicts += 1;
      }
    }
  }

  /** @param {string} number An empty one takes it away. */
  const numbered = (number) => ({
    externalInventoryNumber: number || null,
    externalInventoryKey: number.toLowerCase() || null,
  });

  /** @param {string} workspaceId */
  const createAsset = (workspaceId, id = randomUUID(), limit = Infinity, external = '') =>
    transaction(async (tx) => {
      const inventoryNumber = await reserveInventoryNumbers(tx, workspaceId);
      if ((await tx.asset.count({ where: { workspaceId } })) >= limit) throw new Error('limit');
      const data = { workspaceId, id, inventoryNumber, name: 'Asset', ...numbered(external) };
      return tx.asset.create({ data: { ...data, type: 'SERVER' } });
    });

  /** @param {string} workspaceId @param {string} id @param {string} number */
  const setNumber = (workspaceId, id, number) =>
    transaction((tx) =>
      tx.asset.update({
        where: { workspaceId_id: { workspaceId, id } },
        data: { ...numbered(number), version: { increment: 1 } },
      }),
    );

  /** @param {number} length @param {(index: number) => Promise<unknown>} run */
  const together = (length, run) =>
    Promise.allSettled(Array.from({ length }, (_, index) => run(index)));
  /** @param {PromiseSettledResult<unknown>[]} results */
  const succeeded = (results) => results.filter(({ status }) => status === 'fulfilled').length;
  /** @param {PromiseSettledResult<unknown>[]} results @param {RegExp} reason */
  const assertRefused = (results, reason) => {
    for (const result of results) {
      if (result.status === 'rejected') assert.match(String(result.reason), reason);
    }
  };

  test('assets created at once in several workspaces get all numbers without a gap', async () => {
    const spaces = [await workspace(), await workspace(), await workspace()];
    conflicts = 0;
    const results = await together(120, (index) => createAsset(String(spaces[index % 3])));
    assert.equal(succeeded(results), 120);
    assert.equal(conflicts, 0, 'creating assets must not end in deadlocks');
    for (const workspaceId of spaces) {
      const assets = await db.asset.findMany({
        where: { workspaceId },
        orderBy: { inventoryNumber: 'asc' },
      });
      assert.deepEqual(
        assets.map(({ inventoryNumber }) => inventoryNumber),
        Array.from({ length: 40 }, (_, index) => index + 1),
      );
    }
  });

  test('a failed transaction gives its number back, and a block belongs to one', async () => {
    const id = await workspace();
    await assert.rejects(
      transaction(async (tx) => {
        assert.equal(await reserveInventoryNumbers(tx, id), 1);
        throw new Error('stop');
      }),
      /stop/,
    );
    const firsts = await Promise.all(
      Array.from({ length: 10 }, () => transaction((tx) => reserveInventoryNumbers(tx, id, 7))),
    );
    assert.deepEqual(
      firsts.sort((x, y) => x - y),
      Array.from({ length: 10 }, (_, index) => index * 7 + 1),
    );
    for (const count of [0, -1, 1.5]) {
      await assert.rejects(
        transaction((tx) => reserveInventoryNumbers(tx, id, count)),
        RangeError,
      );
    }
  });

  test('somebody who creates an asset waits only for others of the same workspace', async () => {
    const [first, second] = [await workspace(), await workspace()];
    await transaction(async (tx) => {
      await reserveInventoryNumbers(tx, first);
      assert.equal((await createAsset(second)).inventoryNumber, 1);
      const impatient = db.$transaction(async (other) => {
        await other.$executeRaw`SET LOCAL lock_timeout = '200ms'`;
        await reserveInventoryNumbers(other, first);
      });
      await assert.rejects(impatient, /lock timeout/);
    });
  });

  test('the limit of a workspace holds when many assets are created at once', async () => {
    const id = await workspace();
    const results = await together(30, () => createAsset(id, randomUUID(), 10));
    assert.equal(succeeded(results), 10);
    assertRefused(results, /limit/);
    assert.equal(await db.asset.count({ where: { workspaceId: id } }), 10);
  });

  test('a repeated request with the same ID creates one asset', async () => {
    const [workspaceId, id] = [await workspace(), randomUUID()];
    const results = await together(8, () => createAsset(workspaceId, id));
    assert.equal(succeeded(results), 1);
    for (const result of results) {
      if (result.status === 'rejected') assert.ok(isUniqueViolation(result.reason));
    }
    // The refused ones leave no gap.
    assert.equal((await createAsset(workspaceId)).inventoryNumber, 2);
  });

  test('of several edits with the same version, only one is saved', async () => {
    const workspaceId = await workspace();
    const { id } = await createAsset(workspaceId);
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        transaction((tx) =>
          tx.asset.updateMany({
            where: { workspaceId, id, version: 1 },
            data: { name: `Edit ${index}`, version: { increment: 1 } },
          }),
        ),
      ),
    );
    assert.equal(
      results.reduce((sum, { count }) => sum + count, 0),
      1,
    );
    const { name, version } = await db.asset.findFirstOrThrow({ where: { id } });
    assert.equal(version, 2);
    assert.equal(name, `Edit ${results.findIndex(({ count }) => count === 1)}`);
  });

  test('an external number that several people enter at once belongs to one asset', async () => {
    const [workspaceId, other] = [await workspace(), await workspace()];
    conflicts = 0;
    const results = await together(12, (index) =>
      createAsset(workspaceId, randomUUID(), Infinity, index % 2 ? 'INV-1' : 'inv-1'),
    );
    assert.equal(succeeded(results), 1);
    for (const result of results) {
      if (result.status === 'fulfilled') continue;
      assert.ok(isUniqueViolation(result.reason, EXTERNAL_INDEX));
      assert.ok(!isUniqueViolation(result.reason, 'Asset_pkey'));
    }
    // The refused ones left no gap, and no other workspace is concerned.
    assert.equal((await createAsset(workspaceId)).inventoryNumber, 2);
    await createAsset(other, randomUUID(), Infinity, 'INV-1');

    /** @type {string[]} */
    const ids = [];
    for (let index = 0; index < 8; index += 1) ids.push((await createAsset(workspaceId)).id);
    const edits = await together(8, (index) => setNumber(workspaceId, String(ids[index]), 'INV-2'));
    assert.equal(succeeded(edits), 1);
    assertRefused(edits, /Unique constraint/);
    const where = { workspaceId, externalInventoryKey: 'inv-2' };
    assert.equal(await db.asset.count({ where }), 1);
    assert.equal(conflicts, 0);
  });

  test('an external number can move to another asset, and is never on two', async () => {
    for (let round = 0; round < 25; round += 1) {
      const workspaceId = await workspace();
      const { id: from } = await createAsset(workspaceId, randomUUID(), Infinity, 'INV-1');
      const { id: to } = await createAsset(workspaceId);
      const [given, taken] = await Promise.allSettled([
        setNumber(workspaceId, from, ''),
        setNumber(workspaceId, to, 'INV-1'),
      ]);
      assert.equal(given.status, 'fulfilled');
      const holders = await db.asset.findMany({
        where: { workspaceId, externalInventoryKey: 'inv-1' },
      });
      assert.deepEqual(
        holders.map(({ id }) => id),
        taken.status === 'fulfilled' ? [to] : [],
      );
      assertRefused([taken], /Unique constraint/);
    }
  });

  test('an asset is either archived or edited when both happen at once', async () => {
    for (let round = 0; round < 15; round += 1) {
      const workspaceId = await workspace();
      const { id } = await createAsset(workspaceId);
      const changes = [{ archivedAt: new Date() }, { name: 'Edited' }];
      const counts = await Promise.all(
        changes.map((data) =>
          transaction((tx) =>
            tx.asset.updateMany({
              where: { workspaceId, id, version: 1, archivedAt: null },
              data: { ...data, version: { increment: 1 } },
            }),
          ),
        ),
      );
      assert.equal(counts.filter(({ count }) => count === 1).length, 1);
      const asset = await db.asset.findFirstOrThrow({ where: { id } });
      assert.equal(asset.version, 2);
      assert.notEqual(asset.archivedAt === null, asset.name === 'Asset');
    }
  });

  test('an address that is added twice at once is stored once', async () => {
    const workspaceId = await workspace();
    const { id: assetId } = await createAsset(workspaceId);
    for (const port of [null, 443]) {
      const results = await together(8, (index) =>
        transaction((tx) =>
          tx.assetAddress.create({
            data: {
              ...{ workspaceId, assetId, kind: 'IP', value: '10.0.0.1', port },
              position: (port ? 8 : 0) + index,
            },
          }),
        ),
      );
      assert.equal(succeeded(results), 1, `port ${port}`);
      assertRefused(results, /Unique constraint/);
    }
    // Two people who add different addresses at the same place in the list.
    const results = await together(2, (index) =>
      transaction((tx) =>
        tx.assetAddress.create({
          data: { workspaceId, assetId, kind: 'IP', value: `10.0.1.${index}`, position: 19 },
        }),
      ),
    );
    assert.equal(succeeded(results), 1);
  });

  for (const [how, end] of /** @type {const} */ ([
    ['is removed', 'delete'],
    ['becomes a Viewer', 'demote'],
  ])) {
    test(`nobody is responsible who ${how} at the same moment`, async () => {
      const ROUNDS = 25;
      conflicts = 0;
      for (let round = 0; round < ROUNDS; round += 1) {
        const userId = randomUUID();
        const workspaceId = await workspace([userId]);
        const assets = [await createAsset(workspaceId), await createAsset(workspaceId)];
        const own = { workspaceId, userId };
        const [ended, ...assigned] = await Promise.allSettled([
          transaction(async (tx) => {
            await tx.$queryRaw`SELECT 1 FROM "Membership"
              WHERE "workspaceId" = ${workspaceId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`;
            await tx.asset.updateMany({
              where: { workspaceId, ownerId: userId },
              data: { ownerId: null, version: { increment: 1 } },
            });
            const where = { workspaceId_userId: own };
            if (end === 'delete') await tx.membership.delete({ where });
            else await tx.membership.update({ where, data: { role: 'VIEWER' } });
          }),
          ...assets.map(({ id }) =>
            transaction((tx) =>
              tx.asset.updateMany({
                where: { workspaceId, id },
                data: { ownerId: userId, version: { increment: 1 } },
              }),
            ),
          ),
        ]);
        assert.equal(ended.status, 'fulfilled');
        assertRefused(assigned, /viewer cannot receive work|Foreign key/i);
        assert.equal(await db.asset.count({ where: { workspaceId, ownerId: userId } }), 0);
      }
    });
  }

  /** @param {string} workspaceId @param {string} type @param {string} from @param {string} to */
  const relate = (workspaceId, type, from, to) =>
    transaction(
      (tx) => tx.$executeRaw`
        INSERT INTO "AssetRelationship" ("workspaceId", id, type, "sourceId", "targetId", "createdById")
        VALUES (${workspaceId}::uuid, gen_random_uuid(), ${type}::text::"RelationshipType",
                ${from}::uuid, ${to}::uuid, ${actor}::uuid)`,
    );

  test('hosts that are added at once never form a circle', async () => {
    for (let round = 0; round < 15; round += 1) {
      const id = await workspace();
      /** @type {string[]} */
      const ids = [];
      for (let index = 0; index < 4; index += 1) ids.push((await createAsset(id)).id);
      const at = (/** @type {number} */ index) => String(ids[index % 4]);
      // Each one alone is fine. All four together would be a circle.
      const results = await together(4, (index) => relate(id, 'RUNS_ON', at(index), at(index + 1)));
      assert.equal(succeeded(results), 3);
      assertRefused(results, /circle/);
    }
  });

  test('the same relationship is stored once, whoever is faster', async () => {
    const id = await workspace();
    const [low, high] = /** @type {[string, string]} */ (
      [(await createAsset(id)).id, (await createAsset(id)).id].sort()
    );
    for (const type of ['CONNECTED_TO', 'DEPENDS_ON', 'RUNS_ON']) {
      assert.equal(succeeded(await together(8, () => relate(id, type, low, high))), 1, type);
    }
    // Whoever forgets to sort a connection is refused and creates no second one.
    const reversed = await together(4, () => relate(id, 'CONNECTED_TO', high, low));
    assert.equal(succeeded(reversed), 0);
  });

  test('locations that are moved at once never form a circle', async () => {
    for (let round = 0; round < 15; round += 1) {
      const workspaceId = await workspace();
      const places = [randomUUID(), randomUUID(), randomUUID()];
      await db.location.createMany({
        data: places.map((id, index) => ({
          ...{ workspaceId, id, name: `P${index}`, nameKey: `p${index}` },
        })),
      });
      const results = await together(3, (index) =>
        transaction((tx) =>
          tx.location.update({
            where: { workspaceId_id: { workspaceId, id: String(places[index]) } },
            data: { parentId: String(places[(index + 1) % 3]) },
          }),
        ),
      );
      assert.equal(succeeded(results), 2);
      assertRefused(results, /inside of itself/);
      assert.equal(await db.location.count({ where: { workspaceId, parentId: null } }), 1);
    }
  });

  test('tags have one row for each name, and their limit holds', async () => {
    const workspaceId = await workspace();
    /** @param {string} nameKey @param {number} limit */
    const createTag = (nameKey, limit) =>
      transaction(async (tx) => {
        await lockWorkspaceStructure(tx, workspaceId);
        if ((await tx.tag.count({ where: { workspaceId } })) >= limit) throw new Error('limit');
        return tx.tag.create({ data: { workspaceId, name: nameKey, nameKey } });
      });
    const same = await together(8, () => createTag('same', 100));
    assert.equal(succeeded(same), 1);
    const different = await together(20, (index) => createTag(`tag ${index}`, 5));
    assert.equal(succeeded(different), 4);
    assertRefused(different, /limit/);
    assert.equal(await db.tag.count({ where: { workspaceId } }), 5);
  });

  test('changes of several assets in the order of their IDs do not block each other', async () => {
    const workspaceId = await workspace();
    for (let index = 0; index < 20; index += 1) await createAsset(workspaceId);
    conflicts = 0;
    const results = await together(12, () =>
      transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Asset" WHERE "workspaceId" = ${workspaceId}::uuid
          ORDER BY id FOR UPDATE`;
        await tx.asset.updateMany({
          where: { workspaceId },
          data: { criticality: 'HIGH', version: { increment: 1 } },
        });
      }),
    );
    assert.equal(succeeded(results), 12);
    assert.equal(conflicts, 0);
    const versions = await db.asset.findMany({ where: { workspaceId }, distinct: ['version'] });
    assert.deepEqual(
      versions.map(({ version }) => version),
      [13],
    );
  });
});
