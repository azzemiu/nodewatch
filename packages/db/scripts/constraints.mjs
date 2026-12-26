import { randomUUID } from 'node:crypto';

/**
 * Rules that Prisma cannot fully track, as PostgreSQL 17 prints them. Update this list
 * together with the migration that changes a rule.
 */
export const EXPECTED_CHECKS = {
  monitor_settings: {
    table: 'Monitor',
    definition: `CHECK ((("intervalSeconds" > 0) AND ("timeoutMs" > 0) AND ("timeoutMs" < (("intervalSeconds")::bigint * 1000)) AND (("expectedStatus" >= 100) AND ("expectedStatus" <= 599))))`,
  },
  resolution_evidence: {
    table: 'Incident',
    definition: `CHECK (((state <> 'RESOLVED'::"IncidentState") OR (("acknowledgedAt" IS NOT NULL) AND ("recoveredAt" IS NOT NULL) AND ("resolvedAt" IS NOT NULL) AND (length(btrim(COALESCE(resolution, ''::text))) > 0))))`,
  },
  task_incident_reference: {
    table: 'Task',
    definition: `CHECK ((((kind = 'PLANNED'::"TaskKind") AND ("incidentId" IS NULL)) OR ((kind <> 'PLANNED'::"TaskKind") AND ("assetId" IS NOT NULL) AND ("incidentId" IS NOT NULL))))`,
  },
  user_email_normalized: {
    table: 'User',
    definition: `CHECK ((email = lower(btrim(email))))`,
  },
};

export const EXPECTED_PARTIAL_INDEXES = {
  one_active_incident: {
    table: 'Incident',
    definition: `CREATE UNIQUE INDEX one_active_incident ON public."Incident" USING btree ("workspaceId", "assetId") WHERE (state <> 'RESOLVED'::"IncidentState")`,
  },
  one_primary_task: {
    table: 'Task',
    definition: `CREATE UNIQUE INDEX one_primary_task ON public."Task" USING btree ("workspaceId", "incidentId") WHERE (kind = 'PRIMARY'::"TaskKind")`,
  },
};

/** @typedef {{ name: string, table: string, definition: string, valid: boolean }} Rule */

/**
 * @param {string} kind
 * @param {Record<string, { table: string, definition: string }>} expected
 * @param {Rule[]} actual
 */
function compare(kind, expected, actual) {
  const problems = [];
  const found = new Map(actual.map((rule) => [rule.name, rule]));
  for (const [name, rule] of Object.entries(expected)) {
    const match = found.get(name);
    if (!match) problems.push(`${kind} ${name} is missing`);
    else if (match.table !== rule.table) problems.push(`${kind} ${name} is on ${match.table}`);
    else if (match.definition !== rule.definition)
      problems.push(`${kind} ${name} has changed: ${match.definition}`);
    else if (!match.valid) problems.push(`${kind} ${name} is not valid for existing rows`);
  }
  for (const name of found.keys()) {
    if (!(name in expected)) problems.push(`${kind} ${name} is not registered in constraints.mjs`);
  }
  return problems;
}

/**
 * Compares the custom rules in the database catalog with the expected definitions.
 *
 * @param {import('pg').Client} client
 */
export async function findDefinitionProblems(client) {
  const checks = await client.query(`
    SELECT con.conname AS name, rel.relname AS table,
           pg_get_constraintdef(con.oid) AS definition, con.convalidated AS valid
    FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE con.contype = 'c' AND con.connamespace = 'public'::regnamespace`);
  const indexes = await client.query(`
    SELECT idx.relname AS name, rel.relname AS table,
           pg_get_indexdef(idx.oid) AS definition, i.indisvalid AND i.indisready AS valid
    FROM pg_index i
    JOIN pg_class idx ON idx.oid = i.indexrelid
    JOIN pg_class rel ON rel.oid = i.indrelid
    WHERE i.indpred IS NOT NULL AND rel.relnamespace = 'public'::regnamespace`);
  return [
    ...compare('CHECK constraint', EXPECTED_CHECKS, checks.rows),
    ...compare('Partial index', EXPECTED_PARTIAL_INDEXES, indexes.rows),
  ];
}

/**
 * Tries to break each rule with temporary rows. Everything runs in one transaction that
 * is always rolled back, so it is safe on a database that holds real data.
 *
 * @param {import('pg').Client} client
 */
export async function findBehaviorProblems(client) {
  const [workspace, asset, incident] = [randomUUID(), randomUUID(), randomUUID()];
  /** @type {string[]} */
  const problems = [];

  /**
   * @param {string} label
   * @param {string | null} constraint Rule that must reject the statement, or null to accept it.
   * @param {string} sql
   * @param {unknown[]} values
   */
  const probe = async (label, constraint, sql, values) => {
    await client.query('SAVEPOINT probe');
    let rejectedBy = null;
    try {
      await client.query(sql, values);
    } catch (error) {
      const failure = /** @type {import('pg').DatabaseError} */ (error);
      rejectedBy = failure.constraint ?? failure.message;
    }
    await client.query('ROLLBACK TO SAVEPOINT probe');
    if (rejectedBy !== constraint) {
      problems.push(
        `${label}: expected ${constraint ?? 'no rejection'}, got ${rejectedBy ?? 'no rejection'}`,
      );
    }
  };

  const insertIncident = `INSERT INTO "Incident" ("workspaceId", "assetId", id, title) VALUES ($1, $2, $3, 'Probe')`;
  const insertTask = `INSERT INTO "Task" ("workspaceId", id, title, kind, "assetId", "incidentId") VALUES ($1, $2, 'Probe', $3, $4, $5)`;
  const updateMonitor = `UPDATE "Monitor" SET "intervalSeconds" = $3, "timeoutMs" = $4, "expectedStatus" = $5 WHERE "workspaceId" = $1 AND "assetId" = $2`;
  const resolve = `UPDATE "Incident" SET state = 'RESOLVED', "acknowledgedAt" = $3, "recoveredAt" = $4, "resolvedAt" = $5, resolution = $6 WHERE "workspaceId" = $1 AND id = $2`;
  const insertUser = `INSERT INTO "User" (id, email, "firstName", "lastName") VALUES ($1, $2, 'Probe', 'Probe')`;
  const now = new Date();

  await client.query('BEGIN');
  try {
    await client.query(`INSERT INTO "Workspace" (id, name) VALUES ($1, 'Probe')`, [workspace]);
    await client.query(
      `INSERT INTO "Asset" ("workspaceId", id, name, kind) VALUES ($1, $2, 'Probe', 'SERVICE')`,
      [workspace, asset],
    );
    await client.query(
      `INSERT INTO "Monitor" ("workspaceId", "assetId", url) VALUES ($1, $2, 'https://probe.example.test')`,
      [workspace, asset],
    );
    await client.query(insertIncident, [workspace, asset, incident]);
    await client.query(insertTask, [workspace, randomUUID(), 'PRIMARY', asset, incident]);

    for (const [label, ...settings] of /** @type {[string, number, number, number][]} */ ([
      ['zero interval', 0, 5000, 200],
      ['zero timeout', 60, 0, 200],
      ['timeout equal to interval', 60, 60000, 200],
      ['status below 100', 60, 5000, 99],
      ['status above 599', 60, 5000, 600],
    ])) {
      await probe(label, 'monitor_settings', updateMonitor, [workspace, asset, ...settings]);
    }
    await probe('valid monitor', null, updateMonitor, [workspace, asset, 60, 59999, 599]);

    for (const [label, ...evidence] of /** @type {[string, ...unknown[]][]} */ ([
      ['resolution without acknowledgement', null, now, now, 'Restored'],
      ['resolution without recovery', now, null, now, 'Restored'],
      ['resolution without a timestamp', now, now, null, 'Restored'],
      ['resolution without an outcome', now, now, now, null],
      ['resolution with a blank outcome', now, now, now, '  '],
    ])) {
      await probe(label, 'resolution_evidence', resolve, [workspace, incident, ...evidence]);
    }
    await probe('complete resolution', null, resolve, [
      workspace,
      incident,
      now,
      now,
      now,
      'Restored',
    ]);

    for (const [
      label,
      rule,
      kind,
      assetId,
      incidentId,
    ] of /** @type {[string, string | null, string, string | null, string | null][]} */ ([
      ['planned task with an incident', 'task_incident_reference', 'PLANNED', asset, incident],
      ['follow-up without an asset', 'task_incident_reference', 'FOLLOW_UP', null, incident],
      ['follow-up without an incident', 'task_incident_reference', 'FOLLOW_UP', asset, null],
      ['second primary task', 'one_primary_task', 'PRIMARY', asset, incident],
      ['planned task', null, 'PLANNED', null, null],
      ['follow-up task', null, 'FOLLOW_UP', asset, incident],
    ])) {
      await probe(label, rule, insertTask, [workspace, randomUUID(), kind, assetId, incidentId]);
    }

    const email = `${randomUUID()}@probe.example.test`;
    await probe('email in upper case', 'user_email_normalized', insertUser, [
      randomUUID(),
      email.toUpperCase(),
    ]);
    await probe('normalized email', null, insertUser, [randomUUID(), email]);

    const second = [workspace, asset, randomUUID()];
    await probe('second active incident', 'one_active_incident', insertIncident, second);
    await client.query(resolve, [workspace, incident, now, now, now, 'Restored']);
    await probe('new incident after resolution', null, insertIncident, second);
  } finally {
    await client.query('ROLLBACK');
  }
  return problems;
}
