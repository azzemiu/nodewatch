import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { defineAssetTests } from './asset-cases.mjs';
import { defineConstraintTests } from './constraint-cases.mjs';

const MIGRATIONS = new URL('./prisma/migrations/', import.meta.url);

/** Reads the migrations in the order in which Prisma applies them. */
async function readMigrations() {
  const entries = await readdir(MIGRATIONS, { withFileTypes: true });
  const names = entries.filter((entry) => entry.isDirectory()).map(({ name }) => name);
  return Promise.all(
    names.sort().map((name) => readFile(new URL(`${name}/migration.sql`, MIGRATIONS), 'utf8')),
  );
}

describe('constraints on PGlite', () => {
  const db = new PGlite();

  before(async () => {
    for (const sql of await readMigrations()) await db.exec(sql);
  });
  after(() => db.close());

  defineConstraintTests(db);
});

describe('asset rules on PGlite', () => {
  const db = new PGlite();

  before(async () => {
    for (const sql of await readMigrations()) await db.exec(sql);
  });
  after(() => db.close());

  defineAssetTests(db);
});

describe('the workspace migrations', () => {
  const [workspace, person] = [
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002',
  ];

  /** Applies the older migrations and adds a workspace as it could exist before this change. */
  async function prepare(name = 'Engineering') {
    const db = new PGlite();
    const migrations = await readMigrations();
    const [foundation = '', ownerRole = ''] = [migrations[4], migrations[3]];
    for (const sql of migrations.slice(0, 3)) await db.exec(sql);
    await db.query(
      `INSERT INTO "User" (id, email, "firstName", "lastName") VALUES ($1, 'alex@example.test', 'Alex', 'Morgan')`,
      [person],
    );
    await db.query('INSERT INTO "Workspace" VALUES ($1, $2)', [workspace, name]);
    await db.query(`INSERT INTO "Membership" VALUES ($1, $2, 'ADMIN')`, [workspace, person]);
    await db.query(
      `INSERT INTO "Task" ("workspaceId", id, title, "assigneeId") VALUES ($1, gen_random_uuid(), 'Review', $2)`,
      [workspace, person],
    );
    await db.exec(ownerRole);
    return { db, migrate: () => db.exec(foundation) };
  }

  test('stop without changes until a person has chosen the owner', async () => {
    const { db, migrate } = await prepare();
    await assert.rejects(migrate(), /do not have exactly one owner/);
    await db.exec('ROLLBACK');
    const { rows } = await db.query('SELECT * FROM "Workspace"');
    assert.deepEqual(rows, [{ id: workspace, name: 'Engineering' }]);
    const { rows: roles } = await db.query('SELECT role FROM "Membership"');
    assert.deepEqual(roles, [{ role: 'ADMIN' }]);

    await db.exec(`UPDATE "Membership" SET role = 'OWNER'`);
    await migrate();
    const { rows: kept } = await db.query(
      `SELECT w.name, w."deletedAt", w."createdAt" IS NOT NULL AS dated, m.role, t.title
       FROM "Workspace" w JOIN "Membership" m ON m."workspaceId" = w.id
       JOIN "Task" t ON t."workspaceId" = w.id AND t."assigneeId" = m."userId"`,
    );
    assert.deepEqual(kept, [
      { name: 'Engineering', deletedAt: null, dated: true, role: 'OWNER', title: 'Review' },
    ]);
    // History starts with this version. Nothing is invented for older workspaces.
    assert.deepEqual((await db.query('SELECT * FROM "WorkspaceEvent"')).rows, []);
    await db.close();
  });

  test('stop when an existing name would not be allowed', async () => {
    const { db, migrate } = await prepare(' Engineering');
    await db.exec(`UPDATE "Membership" SET role = 'OWNER'`);
    await assert.rejects(migrate(), /Some workspace names/);
    await db.close();
  });
});

test('emails of older invitations count as unknown, so that none is sent twice', async () => {
  const db = new PGlite();
  const migrations = await readMigrations();
  for (const sql of migrations.slice(0, 7)) await db.exec(sql);
  const [workspace, person] = [
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002',
  ];
  await db.query(
    `INSERT INTO "User" (id, email, "firstName", "lastName") VALUES ($1, 'alex@example.test', 'Alex', 'Morgan')`,
    [person],
  );
  await db.exec(`BEGIN;
    INSERT INTO "Workspace" (id, name) VALUES ('${workspace}', 'Engineering');
    INSERT INTO "Membership" ("workspaceId", "userId", role) VALUES ('${workspace}', '${person}', 'OWNER');
    COMMIT`);
  for (const delivery of ['PENDING', 'SENT', 'FAILED']) {
    await db.query(
      `INSERT INTO "WorkspaceInvitation" ("workspaceId", id, email, role, "tokenDigest", "invitedById", "expiresAt", delivery)
       VALUES ($1, gen_random_uuid(), lower($3) || '@example.test', 'MEMBER', $3, $2, now() + interval '1 day', $3::text::"InvitationDelivery")`,
      [workspace, person, delivery],
    );
  }
  for (const sql of migrations.slice(7)) await db.exec(sql);
  const { rows } = await db.query(
    'SELECT "tokenDigest" AS before, delivery::text AS after FROM "WorkspaceInvitation" ORDER BY 1',
  );
  assert.deepEqual(rows, [
    { before: 'FAILED', after: 'FAILED' },
    { before: 'PENDING', after: 'UNKNOWN' },
    { before: 'SENT', after: 'SENT' },
  ]);
  await db.close();
});

describe('the authentication migration', () => {
  /** @param {string[]} emails Accounts that exist before the migration. */
  async function prepare(emails) {
    const db = new PGlite();
    const [initial = '', authentication = ''] = await readMigrations();
    await db.exec(initial);
    for (const email of emails) {
      await db.query('INSERT INTO "User" (id, email) VALUES (gen_random_uuid(), $1)', [email]);
    }
    return { db, migrate: () => db.exec(authentication) };
  }

  test('keeps existing accounts and normalizes their addresses', async () => {
    const { db, migrate } = await prepare(['Alex@Example.test', 'sam@example.test']);
    const { rows: before } = await db.query('SELECT id FROM "User" ORDER BY id');
    await migrate();
    const { rows } = await db.query('SELECT id FROM "User" ORDER BY id');
    assert.deepEqual(rows, before);
    const { rows: users } = await db.query(
      'SELECT email, "firstName", "emailVerifiedAt" FROM "User" ORDER BY email',
    );
    assert.deepEqual(users, [
      { email: 'alex@example.test', firstName: '', emailVerifiedAt: null },
      { email: 'sam@example.test', firstName: '', emailVerifiedAt: null },
    ]);
    await db.close();
  });

  test('stops without changes when addresses differ only in case', async () => {
    const { db, migrate } = await prepare(['Alex@example.test', 'alex@example.test']);
    await assert.rejects(migrate(), /same email address in different spelling/);
    await db.exec('ROLLBACK');
    const { rows } = await db.query('SELECT * FROM "User" ORDER BY email');
    assert.deepEqual(
      rows.map((row) => Object.keys(/** @type {object} */ (row))),
      [
        ['id', 'email'],
        ['id', 'email'],
      ],
    );
    await db.close();
  });
});
