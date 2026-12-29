import assert from 'node:assert/strict';
import { before, test } from 'node:test';

/**
 * @typedef {object} Database
 * @property {(sql: string, values?: unknown[]) => Promise<unknown>} query Runs one statement.
 * @property {(sql: string) => Promise<unknown>} exec Runs several statements.
 */

const id = (/** @type {number} */ n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const [a, b, asset, incident, user, owner] = [1, 2, 3, 4, 5, 14].map(id);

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
    INSERT INTO "User" (id,email,"firstName","lastName") VALUES
      ('${user}','engineer@example.test','Test','Engineer'), ('${owner}','owner@example.test','Test','Owner');
    INSERT INTO "Membership" VALUES
      ('${a}', '${user}', 'MEMBER'), ('${a}', '${owner}', 'OWNER'), ('${b}', '${owner}', 'OWNER');
    INSERT INTO "WorkspaceCounter" VALUES ('${a}', 100), ('${b}', 100);
    INSERT INTO "Asset" ("workspaceId",id,"inventoryNumber",name,type) VALUES ('${a}','${asset}',1,'Portal','WEBSITE');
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

  test('a workspace cannot exist without an owner', async () => {
    const noOwner = { code: '23514', constraint: 'workspace_requires_owner' };
    const created = `INSERT INTO "Workspace" VALUES ('${id(15)}', 'C')`;
    await assert.rejects(db.query(created), noOwner);
    await assert.rejects(
      db.exec(`${created}; INSERT INTO "Membership" VALUES ('${id(15)}', '${user}', 'ADMIN');`),
      noOwner,
    );
    const ofOwner = `WHERE "workspaceId" = '${b}' AND "userId" = '${owner}'`;
    await assert.rejects(db.query(`UPDATE "Membership" SET role = 'ADMIN' ${ofOwner}`), noOwner);
    await assert.rejects(db.query(`DELETE FROM "Membership" ${ofOwner}`), noOwner);
  });
  test('a deleted workspace keeps its owner', async () => {
    await db.query('UPDATE "Workspace" SET "deletedAt" = now() WHERE id = $1', [b]);
    await assert.rejects(db.query('DELETE FROM "Membership" WHERE "workspaceId" = $1', [b]), {
      constraint: 'workspace_requires_owner',
    });
    await db.query('UPDATE "Workspace" SET "deletedAt" = NULL WHERE id = $1', [b]);
  });
  test('a workspace cannot have two owners', async () => {
    await assert.rejects(
      db.query(`UPDATE "Membership" SET role = 'OWNER' WHERE "userId" = $1`, [user]),
      { code: '23505', constraint: 'one_workspace_owner' },
    );
  });
  test('ownership moves within one transaction', async () => {
    /** @param {string} from @param {string} to */
    const transfer = (from, to) =>
      db.exec(`BEGIN;
      UPDATE "Membership" SET role = 'ADMIN' WHERE "workspaceId" = '${a}' AND "userId" = '${from}';
      UPDATE "Membership" SET role = 'OWNER' WHERE "workspaceId" = '${a}' AND "userId" = '${to}';
      COMMIT;`);
    await transfer(`${owner}`, `${user}`);
    await transfer(`${user}`, `${owner}`);
  });
  test('a workspace name is trimmed and has 1 to 60 characters', async () => {
    const rename = 'UPDATE "Workspace" SET name = $1 WHERE id = $2';
    for (const name of ['', ' ', ' A', 'A ', 'x'.repeat(61)]) {
      await assert.rejects(db.query(rename, [name, a]), { constraint: 'workspace_name_valid' });
    }
    await db.query(rename, ['ü'.repeat(60), a]);
  });
  test('a viewer cannot receive work, but keeps finished tasks', async () => {
    const setRole = 'UPDATE "Membership" SET role = $1 WHERE "workspaceId" = $2 AND "userId" = $3';
    const task = `INSERT INTO "Task" ("workspaceId",id,title,"assigneeId") VALUES ($1,$2,'T',$3)`;
    const assetOf = `INSERT INTO "Asset" ("workspaceId",id,"inventoryNumber",name,type,"ownerId") VALUES ($1,$2,2,'S','SERVER',$3)`;
    await db.query(task, [a, id(18), user]);
    await db.query(task, [a, id(19), null]);
    await db.query(assetOf, [a, id(20), null]);
    await db.query(`UPDATE "Task" SET state = 'DONE' WHERE id = $1`, [id(18)]);
    await db.query(setRole, ['VIEWER', a, user]);

    const noTask = { code: '23514', constraint: 'task_assignee_can_work' };
    const noAsset = { code: '23514', constraint: 'asset_owner_can_work' };
    const assign = 'UPDATE "Task" SET "assigneeId" = $1 WHERE id = $2';
    await assert.rejects(db.query(task, [a, id(21), user]), noTask);
    await assert.rejects(db.query(assign, [user, id(19)]), noTask);
    await assert.rejects(db.query(assetOf, [a, id(21), user]), noAsset);
    await assert.rejects(
      db.query('UPDATE "Asset" SET "ownerId" = $1 WHERE id = $2', [user, id(20)]),
      noAsset,
    );
    // Other changes of a finished task are possible, also when they repeat the assignee.
    await db.query(`UPDATE "Task" SET title = 'X', "assigneeId" = $1 WHERE id = $2`, [
      user,
      id(18),
    ]);
    await db.query(setRole, ['MEMBER', a, user]);
    await db.query(assign, [user, id(19)]);
  });
  test('one open invitation per address, which belongs to its workspace', async () => {
    const insert = `INSERT INTO "WorkspaceInvitation" ("workspaceId",id,email,role,"tokenDigest","invitedById","expiresAt")
      VALUES ($1,$2,$3,'MEMBER',($2::uuid)::text,$4,now() + interval '7 days')`;
    const close = 'UPDATE "WorkspaceInvitation" SET "revokedAt" = now() WHERE id = $1';
    await db.query(insert, [a, id(30), 'new@example.test', owner]);
    await db.query(insert, [b, id(31), 'new@example.test', owner]);
    const again = [a, id(32), 'new@example.test', owner];
    await assert.rejects(db.query(insert, again), {
      code: '23505',
      constraint: 'one_open_invitation',
    });
    // Time alone does not free the address. The application replaces an expired invitation.
    await db.query(
      `UPDATE "WorkspaceInvitation" SET "lastSentAt" = now() - interval '9 days', "expiresAt" = now() - interval '2 days' WHERE id = $1`,
      [id(30)],
    );
    await assert.rejects(db.query(insert, again), { constraint: 'one_open_invitation' });
    await db.query(close, [id(30)]);
    await db.query(insert, again);
    await assert.rejects(db.query(insert, [id(98), id(33), 'x@example.test', owner]), {
      code: '23503',
    });
  });
  test('a finished task remembers who did it after the person has left', async () => {
    const gone = `UPDATE "Task" SET "completedById" = $2, "assigneeId" = NULL WHERE id = $1`;
    await db.query(gone, [id(18), user]);
    await assert.rejects(
      db.query('UPDATE "Task" SET "completedById" = $1 WHERE id = $2', [id(99), id(18)]),
      { code: '23503' },
    );
  });
  test('the history of a workspace only grows and survives the membership', async () => {
    const insert = `INSERT INTO "WorkspaceEvent" ("workspaceId",id,type,"actorId","targetType","targetId",metadata)
      VALUES ($1,$2,'WORKSPACE_CREATED',$3,'WORKSPACE',$1,$4)`;
    await db.query(insert, [a, id(16), user, '{"name":"A"}']);
    await assert.rejects(db.query(insert, [a, id(17), user, '"text"']), {
      constraint: 'workspace_event_metadata_object',
    });
    await db.query('UPDATE "Task" SET "assigneeId" = NULL WHERE "assigneeId" = $1', [user]);
    await db.query('DELETE FROM "Membership" WHERE "userId" = $1', [user]);
    for (const change of [
      'DELETE FROM "WorkspaceEvent"',
      `UPDATE "WorkspaceEvent" SET metadata = '{}'`,
      'TRUNCATE "WorkspaceEvent"',
    ]) {
      await assert.rejects(db.query(change), { constraint: 'workspace_event_append_only' });
    }
    await db.query('SELECT 1 / count(*) FROM "WorkspaceEvent" WHERE "actorId" = $1', [user]);
  });
}
