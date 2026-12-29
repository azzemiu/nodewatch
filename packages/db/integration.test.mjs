import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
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
      'AssetAddress',
      'AssetRelationship',
      'AssetTag',
      'CheckResult',
      'EmailVerificationToken',
      'Incident',
      'Location',
      'Membership',
      'Monitor',
      'PasswordCredential',
      'PasswordResetToken',
      'RefreshToken',
      'Session',
      'Tag',
      'Task',
      'User',
      'Workspace',
      'WorkspaceCounter',
      'WorkspaceEvent',
      'WorkspaceInvitation',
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
    for (const table of [
      'User',
      'Workspace',
      'WorkspaceEvent',
      'WorkspaceInvitation',
      'WorkspaceCounter',
      'Asset',
      'AssetAddress',
      'AssetRelationship',
      'Location',
      'Tag',
      'Monitor',
      'Incident',
      'Task',
    ]) {
      const { rows } = await client.query(`SELECT count(*)::int AS count FROM "${table}"`);
      assert.equal(rows[0].count, 0, table);
    }
  });
});

test('a database from before workspaces had owners keeps its data when it is updated', async () => {
  const url = await server.createDatabase({ migrate: false });
  const client = await open(url);
  const directory = new URL('./prisma/migrations/', import.meta.url);
  const older = (await readdir(directory))
    .filter((name) => /^\d/.test(name))
    .sort()
    .slice(0, 3);
  assert.equal(older.at(-1), '20261226085120_email_verification_and_password_reset');
  try {
    for (const name of older) {
      await client.query(await readFile(new URL(`${name}/migration.sql`, directory), 'utf8'));
      await runPrisma(url, 'migrate', 'resolve', '--applied', name);
    }
    const [workspace, user] = [randomUUID(), randomUUID()];
    await client.query(
      `INSERT INTO "User" (id, email, "firstName", "lastName", "emailVerifiedAt") VALUES ($1, 'alex@example.test', 'Alex', 'Morgan', now())`,
      [user],
    );
    await client.query('INSERT INTO "Workspace" (id, name) VALUES ($1, $2)', [workspace, 'Old']);
    await client.query(`INSERT INTO "Membership" VALUES ($1, $2, 'ADMIN')`, [workspace, user]);
    await client.query(
      `INSERT INTO "Task" ("workspaceId", id, title, "assigneeId") VALUES ($1, gen_random_uuid(), 'Review', $2)`,
      [workspace, user],
    );
    // Nobody is made an owner automatically.
    await assert.rejects(runPrisma(url, 'migrate', 'deploy'), /exactly one owner/);
    await client.query(`UPDATE "Membership" SET role = 'OWNER'`);
    const failed = '20261228064200_workspace_foundation';
    await runPrisma(url, 'migrate', 'resolve', '--rolled-back', failed);
    await runPrisma(url, 'migrate', 'deploy');

    const { rows } = await client.query(
      `SELECT u.email, u."emailConfirmedAt", w.name, w."deletedAt", m.role, t.title, t."completedById"
       FROM "Membership" m JOIN "User" u ON u.id = m."userId" JOIN "Workspace" w ON w.id = m."workspaceId"
       JOIN "Task" t ON t."workspaceId" = w.id AND t."assigneeId" = u.id`,
    );
    assert.deepEqual(rows, [
      {
        email: 'alex@example.test',
        emailConfirmedAt: null,
        name: 'Old',
        deletedAt: null,
        role: 'OWNER',
        title: 'Review',
        completedById: null,
      },
    ]);
    assert.deepEqual(await findDefinitionProblems(client), []);
    assert.deepEqual(await findBehaviorProblems(client), []);
    const diff = ['migrate', 'diff', '--from-config-datasource', '--exit-code'];
    await runPrisma(url, ...diff, '--to-schema', 'prisma/schema.prisma');
  } finally {
    await client.end();
  }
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
    [
      'an index on an expression, which Prisma does not report',
      'CREATE INDEX hidden ON "Asset" ("workspaceId", (lower(name)))',
      /hidden is not registered/,
    ],
    [
      'a unique index that treats empty values as equal, which Prisma does not report',
      `DROP INDEX "Location_workspaceId_parentId_nameKey_key";
       CREATE UNIQUE INDEX "Location_workspaceId_parentId_nameKey_key"
         ON "Location" ("workspaceId", "parentId", "nameKey") NULLS NOT DISTINCT`,
      /parentId_nameKey_key is not registered/,
    ],
    [
      'a disabled trigger',
      'ALTER TABLE "Membership" DISABLE TRIGGER membership_keeps_owner',
      /membership_keeps_owner is not active/,
    ],
    [
      'a missing trigger',
      'DROP TRIGGER workspace_event_append_only ON "WorkspaceEvent"',
      /workspace_event_append_only is missing/,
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

describe('ownership with several connections', () => {
  const ROUNDS = 25;
  /** @type {pg.Client[]} */
  let clients;
  before(async () => {
    const url = await server.createDatabase();
    clients = await Promise.all(Array.from({ length: 3 }, () => open(url)));
  });
  after(() => Promise.all(clients.map((client) => client.end())));

  /** Creates a workspace whose first person is the owner. The others are admins. */
  async function prepare(people = 3) {
    const [client] = /** @type {[pg.Client]} */ (/** @type {unknown} */ (clients));
    const workspace = randomUUID();
    const members = Array.from({ length: people }, () => randomUUID());
    await client.query('BEGIN');
    await client.query(`INSERT INTO "Workspace" VALUES ($1, 'Race')`, [workspace]);
    for (const [index, person] of members.entries()) {
      await client.query(
        `INSERT INTO "User" (id, email, "firstName", "lastName") VALUES ($1, $2, 'A', 'B')`,
        [person, `${person}@example.test`],
      );
      await client.query('INSERT INTO "Membership" VALUES ($1, $2, $3)', [
        workspace,
        person,
        index === 0 ? 'OWNER' : 'ADMIN',
      ]);
    }
    await client.query('COMMIT');
    return { workspace, members };
  }

  /**
   * Runs the statements of each connection at the same time, without any lock of the
   * application. Returns the error code of each transaction, or "ok".
   *
   * @param {[string, unknown[]][][]} transactions
   */
  function race(transactions) {
    return Promise.all(
      transactions.map(async (statements, index) => {
        const client = /** @type {pg.Client} */ (clients[index]);
        try {
          await client.query('BEGIN');
          for (const [sql, values] of statements) await client.query(sql, values);
          await client.query('COMMIT');
          return 'ok';
        } catch (error) {
          await client.query('ROLLBACK');
          return /** @type {pg.DatabaseError} */ (error).code ?? 'unknown';
        }
      }),
    );
  }

  /** @param {string} workspace */
  async function countOwners(workspace) {
    const { rows } = await /** @type {pg.Client} */ (clients[0]).query(
      `SELECT count(*)::int AS count FROM "Membership" WHERE "workspaceId" = $1 AND role = 'OWNER'`,
      [workspace],
    );
    return rows[0].count;
  }

  const setRole = 'UPDATE "Membership" SET role = $3 WHERE "workspaceId" = $1 AND "userId" = $2';

  test('simultaneous transfers leave exactly one owner', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { workspace, members } = await prepare();
      const [from, ...others] = members;
      const results = await race(
        others.map((to) => [
          [setRole, [workspace, from, 'ADMIN']],
          [setRole, [workspace, to, 'OWNER']],
        ]),
      );
      assert.equal(await countOwners(workspace), 1);
      assert.deepEqual([...results].sort(), ['23505', 'ok']);
    }
  });

  test('an owner who leaves during a transfer never leaves the workspace without one', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { workspace, members } = await prepare(2);
      const [from, to] = members;
      await race([
        [
          [setRole, [workspace, from, 'ADMIN']],
          [setRole, [workspace, to, 'OWNER']],
        ],
        [
          [
            'DELETE FROM "Membership" WHERE "workspaceId" = $1 AND "userId" = $2',
            [workspace, from],
          ],
        ],
        [['DELETE FROM "Membership" WHERE "workspaceId" = $1 AND "userId" = $2', [workspace, to]]],
      ]);
      assert.equal(await countOwners(workspace), 1);
    }
  });

  test('a transfer without a new owner fails when it is committed', async () => {
    const { workspace, members } = await prepare(1);
    assert.deepEqual(await race([[[setRole, [workspace, members[0], 'ADMIN']]]]), ['23514']);
    assert.equal(await countOwners(workspace), 1);
  });
});
