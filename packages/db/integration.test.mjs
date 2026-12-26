import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import pg from 'pg';
import { defineConstraintTests } from './constraint-cases.mjs';
import { findBehaviorProblems, findDefinitionProblems } from './scripts/constraints.mjs';

// These tests never read DATABASE_URL or packages/db/.env. They use TEST_DATABASE_URL when
// it is set and a disposable container otherwise. In both cases they work only in
// databases that they create under a random name.

const run = promisify(execFile);
const PRISMA_CLI = createRequire(import.meta.url).resolve('prisma/build/index.js');

/** @type {string | undefined} */
let container;
/** @type {string} */
let serverUrl;
/** @type {string[]} */
const databases = [];

async function startContainer() {
  const compose = await readFile(new URL('../../compose.yaml', import.meta.url), 'utf8');
  const image = /image: (postgres:\S+)/.exec(compose)?.[1];
  assert.ok(image, 'compose.yaml must name a PostgreSQL image');
  const password = randomBytes(16).toString('hex');
  const name = `nodewatch-test-${randomBytes(4).toString('hex')}`;
  const { stdout } = await run('docker', [
    ...['run', '--detach', '--rm', '--name', name],
    ...['--env', `POSTGRES_PASSWORD=${password}`, '--publish', '127.0.0.1::5432'],
    ...['--tmpfs', '/var/lib/postgresql/data', image],
  ]);
  container = stdout.trim();
  const { stdout: address } = await run('docker', ['port', container, '5432/tcp']);
  return `postgresql://postgres:${password}@${address.trim()}/postgres`;
}

/** @param {string} url */
async function waitForServer(url) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 2000 });
    try {
      await client.connect();
      await client.end();
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await delay(500);
    }
  }
}

/** @param {string} sql */
async function onServer(sql) {
  const client = new pg.Client({ connectionString: serverUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/**
 * @param {string} url
 * @param {...string} args
 */
async function prisma(url, ...args) {
  const { stdout } = await run(process.execPath, [PRISMA_CLI, ...args], {
    cwd: import.meta.dirname,
    env: { ...process.env, DATABASE_URL: url },
  });
  return stdout;
}

/** Creates an empty database and applies the migrations with Prisma. */
async function createDatabase() {
  const name = `nodewatch_test_${randomBytes(6).toString('hex')}`;
  await onServer(`CREATE DATABASE ${name}`);
  databases.push(name);
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  await prisma(url.href, 'migrate', 'deploy');
  return url.href;
}

/** @param {string} url */
async function open(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
}

before(async () => {
  serverUrl = process.env['TEST_DATABASE_URL'] || (await startContainer());
  await waitForServer(serverUrl);
});

after(async () => {
  if (container) {
    await run('docker', ['stop', container]);
  } else {
    for (const name of databases) await onServer(`DROP DATABASE ${name}`);
  }
});

describe('migrations', () => {
  /** @type {string} */
  let url;
  /** @type {pg.Client} */
  let client;
  before(async () => {
    url = await createDatabase();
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
      'Incident',
      'Membership',
      'Monitor',
      'Task',
      'User',
      'Workspace',
    ]);
  });

  test('can be deployed again without changes', async () => {
    const history = 'SELECT * FROM _prisma_migrations ORDER BY id';
    const { rows: before } = await client.query(history);
    assert.match(await prisma(url, 'migrate', 'deploy'), /No pending migrations/);
    assert.deepEqual((await client.query(history)).rows, before);
  });

  test('match the Prisma schema', async () => {
    const diff = ['migrate', 'diff', '--from-config-datasource', '--exit-code'];
    await prisma(url, ...diff, '--to-schema', 'prisma/schema.prisma');
  });

  test('contain the custom rules with the expected definition and behavior', async () => {
    assert.deepEqual(await findDefinitionProblems(client), []);
    assert.deepEqual(await findBehaviorProblems(client), []);
  });

  test('are verified without leaving rows behind', async () => {
    for (const table of ['Workspace', 'Asset', 'Monitor', 'Incident', 'Task']) {
      const { rows } = await client.query(`SELECT count(*)::int AS count FROM "${table}"`);
      assert.equal(rows[0].count, 0, table);
    }
  });
});

describe('integrity verification detects', () => {
  /** @type {pg.Client} */
  let client;
  before(async () => {
    client = await open(await createDatabase());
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
    client = await open(await createDatabase());
  });
  after(() => client.end());

  defineConstraintTests({
    query: (sql, values) => client.query(sql, values),
    exec: (sql) => client.query(sql),
  });
});
