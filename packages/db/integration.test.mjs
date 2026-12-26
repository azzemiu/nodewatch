import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { defineConstraintTests } from './constraint-cases.mjs';
import { runPrisma, TestServer } from './dist/testing.js';
import { findBehaviorProblems, findDefinitionProblems } from './scripts/constraints.mjs';

/** @type {TestServer} */
let server;

/** @param {string} url */
async function open(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
}

before(async () => {
  server = await TestServer.start();
});
after(() => server.stop());

describe('migrations', () => {
  /** @type {string} */
  let url;
  /** @type {pg.Client} */
  let client;
  before(async () => {
    url = await server.createDatabase();
    client = await open(url);
  });
  after(() => client.end());

  test('create the expected tables', async () => {
    const { rows } = await client.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
    );
    assert.deepEqual(rows.map((row) => row.tablename).sort(), [
      'Asset',
      'CheckResult',
      'EmailVerificationToken',
      'Incident',
      'Membership',
      'Monitor',
      'PasswordCredential',
      'PasswordResetToken',
      'RefreshToken',
      'Session',
      'Task',
      'User',
      'Workspace',
    ]);
  });

  test('can be deployed again without changes', async () => {
    const history = 'SELECT * FROM _prisma_migrations ORDER BY id';
    const { rows: before } = await client.query(history);
    assert.match(await runPrisma(url, 'migrate', 'deploy'), /No pending migrations/);
    assert.deepEqual((await client.query(history)).rows, before);
  });

  test('match the Prisma schema', async () => {
    const diff = ['migrate', 'diff', '--from-config-datasource', '--exit-code'];
    await runPrisma(url, ...diff, '--to-schema', 'prisma/schema.prisma');
  });

  test('contain the custom rules with the expected definition and behavior', async () => {
    assert.deepEqual(await findDefinitionProblems(client), []);
    assert.deepEqual(await findBehaviorProblems(client), []);
  });

  test('are verified without leaving rows behind', async () => {
    for (const table of ['User', 'Workspace', 'Asset', 'Monitor', 'Incident', 'Task']) {
      const { rows } = await client.query(`SELECT count(*)::int AS count FROM "${table}"`);
      assert.equal(rows[0].count, 0, table);
    }
  });
});

describe('integrity verification detects', () => {
  /** @type {pg.Client} */
  let client;
  before(async () => {
    client = await open(await server.createDatabase());
  });
  after(() => client.end());

  // Each case weakens one rule inside a transaction that is rolled back.
  /** @type {[string, string, RegExp][]} */
  const cases = [
    [
      'a missing CHECK constraint',
      'ALTER TABLE "Monitor" DROP CONSTRAINT monitor_settings',
      /monitor_settings is missing/,
    ],
    [
      'a weakened CHECK constraint',
      `ALTER TABLE "Incident" DROP CONSTRAINT resolution_evidence;
       ALTER TABLE "Incident" ADD CONSTRAINT resolution_evidence CHECK (state <> 'RESOLVED' OR "resolvedAt" IS NOT NULL)`,
      /resolution_evidence has changed/,
    ],
    [
      'a CHECK constraint that skipped existing rows',
      `DO $$ DECLARE rule text := pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'task_incident_reference';
       BEGIN
         ALTER TABLE "Task" DROP CONSTRAINT task_incident_reference;
         EXECUTE 'ALTER TABLE "Task" ADD CONSTRAINT task_incident_reference ' || rule || ' NOT VALID';
       END $$`,
      /task_incident_reference/,
    ],
    [
      'an unregistered CHECK constraint',
      'ALTER TABLE "Workspace" ADD CONSTRAINT extra CHECK (length(name) > 0)',
      /extra is not registered/,
    ],
    ['a missing partial index', 'DROP INDEX one_primary_task', /one_primary_task is missing/],
    [
      'a partial index with another predicate',
      `DROP INDEX one_active_incident;
       CREATE UNIQUE INDEX one_active_incident ON "Incident" ("workspaceId", "assetId") WHERE state = 'OPEN'`,
      /one_active_incident has changed/,
    ],
    [
      'a partial index that is no longer unique',
      `DROP INDEX one_primary_task;
       CREATE INDEX one_primary_task ON "Task" ("workspaceId", "incidentId") WHERE kind = 'PRIMARY'`,
      /one_primary_task has changed/,
    ],
  ];
  for (const [name, sql, expected] of cases) {
    test(name, async () => {
      await client.query('BEGIN');
      try {
        await client.query(sql);
        const problems = await findDefinitionProblems(client);
        assert.equal(problems.length, 1);
        assert.match(problems[0] ?? '', expected);
      } finally {
        await client.query('ROLLBACK');
      }
    });
  }

  test('a rule that no longer rejects invalid rows', async () => {
    await client.query('ALTER TABLE "Monitor" DROP CONSTRAINT monitor_settings');
    const problems = await findBehaviorProblems(client);
    assert.equal(problems.length, 5);
    assert.match(problems[0] ?? '', /expected monitor_settings, got no rejection/);
  });
});

describe('constraints on PostgreSQL', () => {
  /** @type {pg.Client} */
  let client;
  before(async () => {
    client = await open(await server.createDatabase());
  });
  after(() => client.end());

  defineConstraintTests({
    query: (sql, values) => client.query(sql, values),
    exec: (sql) => client.query(sql),
  });
});
