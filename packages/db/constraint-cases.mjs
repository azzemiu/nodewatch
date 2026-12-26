import assert from 'node:assert/strict';
import { before, test } from 'node:test';

/**
 * @typedef {object} Database
 * @property {(sql: string, values?: unknown[]) => Promise<unknown>} query Runs one statement.
 * @property {(sql: string) => Promise<unknown>} exec Runs several statements.
 */

const id = (/** @type {number} */ n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const [a, b, asset, incident, user] = [1, 2, 3, 4, 5].map(id);

/**
 * Registers the constraint tests for a disposable database that has all migrations applied.
 * The tests write rows that they do not remove.
 *
 * @param {Database} db
 */
export function defineConstraintTests(db) {
  before(async () => {
    await db.exec(`
    INSERT INTO "Workspace" VALUES ('${a}', 'A'), ('${b}', 'B');
    INSERT INTO "User" (id,email,"firstName","lastName") VALUES ('${user}','engineer@example.test','Test','Engineer');
    INSERT INTO "Membership" VALUES ('${a}', '${user}', 'MEMBER');
    INSERT INTO "Asset" ("workspaceId",id,name,kind) VALUES ('${a}','${asset}','Portal','SERVICE');
    INSERT INTO "Monitor" ("workspaceId","assetId",url) VALUES ('${a}','${asset}','https://portal.example.test');
    INSERT INTO "Incident" ("workspaceId","assetId",id,title) VALUES ('${a}','${asset}','${incident}','Offline');
    INSERT INTO "Task" ("workspaceId",id,title,kind,"assetId","incidentId","assigneeId")
      VALUES ('${a}','${id(6)}','Restore portal','PRIMARY','${asset}','${incident}','${user}');
  `);
  });

  test('an email address is unique regardless of case', async () => {
    const sql = 'INSERT INTO "User" (id,email,"firstName","lastName") VALUES ($1,$2,$3,$4)';
    await assert.rejects(db.query(sql, [id(9), 'engineer@example.test', 'A', 'B']), {
      code: '23505',
    });
    for (const email of ['Engineer@example.test', ' engineer@example.test']) {
      await assert.rejects(db.query(sql, [id(9), email, 'A', 'B']), { code: '23514' });
    }
  });
  test('a task cannot reference another workspace’s asset', async () => {
    await assert.rejects(
      db.query('INSERT INTO "Task" ("workspaceId",id,title,"assetId") VALUES ($1,$2,$3,$4)', [
        b,
        id(7),
        'Review',
        asset,
      ]),
      { code: '23503' },
    );
  });
  test('an assignee needs membership in this workspace', async () => {
    await assert.rejects(
      db.query('INSERT INTO "Task" ("workspaceId",id,title,"assigneeId") VALUES ($1,$2,$3,$4)', [
        b,
        id(8),
        'Review',
        user,
      ]),
      { code: '23503' },
    );
  });
  test('replaying a check slot is rejected', async () => {
    const sql =
      'INSERT INTO "CheckResult" ("workspaceId","assetId","scheduledAt","checkedAt",success,"durationMs") VALUES ($1,$2,$3,now(),false,1000)';
    const values = [a, asset, '2026-01-01T00:00:00Z'];
    await db.query(sql, values);
    await assert.rejects(db.query(sql, values), { code: '23505' });
  });
  test('a second active incident on the same monitor is rejected', async () => {
    await assert.rejects(
      db.query('INSERT INTO "Incident" ("workspaceId","assetId",id,title) VALUES ($1,$2,$3,$4)', [
        a,
        asset,
        id(9),
        'Still offline',
      ]),
      { code: '23505', constraint: 'one_active_incident' },
    );
  });
  test('one primary task and additional follow-ups can coexist', async () => {
    const sql =
      'INSERT INTO "Task" ("workspaceId",id,title,kind,"assetId","incidentId") VALUES ($1,$2,$3,$4,$5,$6)';
    await assert.rejects(db.query(sql, [a, id(10), 'Duplicate', 'PRIMARY', asset, incident]), {
      code: '23505',
      constraint: 'one_primary_task',
    });
    await db.query(sql, [a, id(11), 'Investigate', 'FOLLOW_UP', asset, incident]);
  });
  test('incident tasks require an asset even with a valid incident ID', async () => {
    await assert.rejects(
      db.query(
        'INSERT INTO "Task" ("workspaceId",id,title,kind,"incidentId") VALUES ($1,$2,$3,$4,$5)',
        [a, id(12), 'Review', 'FOLLOW_UP', incident],
      ),
      { code: '23514' },
    );
  });
  test('closing without evidence fails, then a new outage is allowed after resolution', async () => {
    await assert.rejects(db.exec(`UPDATE "Incident" SET state='RESOLVED'`), { code: '23514' });
    await db.exec(`BEGIN;
    UPDATE "Incident" SET state='RESOLVED',"acknowledgedAt"=now(),"recoveredAt"=now(),"resolvedAt"=now(),resolution='Restored';
    UPDATE "Task" SET state='DONE' WHERE kind='PRIMARY';
    INSERT INTO "Incident" ("workspaceId","assetId",id,title) VALUES ('${a}','${asset}','${id(13)}','New outage');
    ROLLBACK;`);
  });
}
