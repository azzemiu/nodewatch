import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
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
