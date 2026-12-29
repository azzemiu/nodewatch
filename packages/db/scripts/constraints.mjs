import { randomUUID } from 'node:crypto';

/**
 * Rules that Prisma cannot fully track, as PostgreSQL 17 prints them. Update this list
 * together with the migration that changes a rule.
 */
export const EXPECTED_CHECKS = {
  asset_address_details_valid: {
    table: 'AssetAddress',
    definition: `CHECK (((("position" >= 0) AND ("position" <= 19)) AND ((port IS NULL) OR ((kind = ANY (ARRAY['HOSTNAME'::"AddressKind", 'IP'::"AddressKind"])) AND ((port >= 1) AND (port <= 65535)))) AND ((label IS NULL) OR ((label = btrim(label)) AND ((char_length(label) >= 1) AND (char_length(label) <= 60))))))`,
  },
  asset_address_valid: {
    table: 'AssetAddress',
    definition: `CHECK (
CASE kind
    WHEN 'IP'::"AddressKind" THEN
    CASE
        WHEN pg_input_is_valid(value, 'inet'::text) THEN (value = host((value)::inet))
        ELSE false
    END
    WHEN 'MAC'::"AddressKind" THEN
    CASE
        WHEN pg_input_is_valid(value, 'macaddr'::text) THEN (value = ((value)::macaddr)::text)
        ELSE false
    END
    WHEN 'HOSTNAME'::"AddressKind" THEN ((char_length(value) <= 253) AND (value ~ '^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?([.][a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)*$'::text))
    WHEN 'URL'::"AddressKind" THEN ((octet_length(value) <= 2000) AND (value ~ '^https?://[^/?#@[:space:]]+/[^[:space:]]*$'::text))
    ELSE NULL::boolean
END)`,
  },
  asset_counts_valid: {
    table: 'Asset',
    definition: `CHECK ((("inventoryNumber" > 0) AND (version > 0) AND ("specsVersion" > 0)))`,
  },
  asset_external_number_valid: {
    table: 'Asset',
    definition: `CHECK (((("externalInventoryNumber" IS NULL) AND ("externalInventoryKey" IS NULL)) OR (("externalInventoryNumber" IS NOT NULL) AND ("externalInventoryKey" IS NOT NULL) AND ("externalInventoryNumber" = btrim("externalInventoryNumber")) AND ((char_length("externalInventoryNumber") >= 1) AND (char_length("externalInventoryNumber") <= 100)) AND ("externalInventoryNumber" !~ '[[:cntrl:]]'::text) AND ("externalInventoryKey" = lower(btrim("externalInventoryKey"))) AND ("externalInventoryKey" <> ''::text))))`,
  },
  asset_name_valid: {
    table: 'Asset',
    definition: `CHECK (((name = btrim(name)) AND ((char_length(name) >= 1) AND (char_length(name) <= 120)) AND (name !~ '[[:cntrl:]]'::text)))`,
  },
  asset_relationship_valid: {
    table: 'AssetRelationship',
    definition: `CHECK ((("sourceId" <> "targetId") AND ((type <> 'CONNECTED_TO'::"RelationshipType") OR ("sourceId" < "targetId"))))`,
  },
  asset_specs_valid: {
    table: 'Asset',
    definition: `CHECK (((jsonb_typeof(specs) = 'object'::text) AND (octet_length((specs)::text) <= 8192)))`,
  },
  asset_texts_valid: {
    table: 'Asset',
    definition: `CHECK ((((description IS NULL) OR ((description = btrim(description)) AND ((char_length(description) >= 1) AND (char_length(description) <= 2000)))) AND ((manufacturer IS NULL) OR ((manufacturer = btrim(manufacturer)) AND ((char_length(manufacturer) >= 1) AND (char_length(manufacturer) <= 100)))) AND ((model IS NULL) OR ((model = btrim(model)) AND ((char_length(model) >= 1) AND (char_length(model) <= 100)))) AND (("serialNumber" IS NULL) OR (("serialNumber" = btrim("serialNumber")) AND ((char_length("serialNumber") >= 1) AND (char_length("serialNumber") <= 100))))))`,
  },
  invitation_email_normalized: {
    table: 'WorkspaceInvitation',
    definition: `CHECK ((email = lower(btrim(email))))`,
  },
  invitation_expires_later: {
    table: 'WorkspaceInvitation',
    definition: `CHECK (("expiresAt" > "lastSentAt"))`,
  },
  invitation_never_owner: {
    table: 'WorkspaceInvitation',
    definition: `CHECK ((role <> 'OWNER'::"Role"))`,
  },
  invitation_one_outcome: {
    table: 'WorkspaceInvitation',
    definition: `CHECK ((num_nonnulls("acceptedAt", "declinedAt", "revokedAt") <= 1))`,
  },
  location_name_valid: {
    table: 'Location',
    definition: `CHECK (((name = btrim(name)) AND ((char_length(name) >= 1) AND (char_length(name) <= 80)) AND (name !~ '[[:cntrl:]]'::text) AND ("nameKey" = lower(btrim("nameKey"))) AND ("nameKey" <> ''::text)))`,
  },
  monitor_settings: {
    table: 'Monitor',
    definition: `CHECK ((("intervalSeconds" > 0) AND ("timeoutMs" > 0) AND ("timeoutMs" < (("intervalSeconds")::bigint * 1000)) AND (("expectedStatus" >= 100) AND ("expectedStatus" <= 599))))`,
  },
  resolution_evidence: {
    table: 'Incident',
    definition: `CHECK (((state <> 'RESOLVED'::"IncidentState") OR (("acknowledgedAt" IS NOT NULL) AND ("recoveredAt" IS NOT NULL) AND ("resolvedAt" IS NOT NULL) AND (length(btrim(COALESCE(resolution, ''::text))) > 0))))`,
  },
  tag_name_valid: {
    table: 'Tag',
    definition: `CHECK (((name = btrim(name)) AND ((char_length(name) >= 1) AND (char_length(name) <= 40)) AND (name !~ '[[:cntrl:]]'::text) AND ("nameKey" = lower(btrim("nameKey"))) AND ("nameKey" <> ''::text)))`,
  },
  task_incident_reference: {
    table: 'Task',
    definition: `CHECK ((((kind = 'PLANNED'::"TaskKind") AND ("incidentId" IS NULL)) OR ((kind <> 'PLANNED'::"TaskKind") AND ("assetId" IS NOT NULL) AND ("incidentId" IS NOT NULL))))`,
  },
  user_email_normalized: {
    table: 'User',
    definition: `CHECK ((email = lower(btrim(email))))`,
  },
  workspace_counter_valid: {
    table: 'WorkspaceCounter',
    definition: `CHECK (("lastInventoryNumber" >= 0))`,
  },
  workspace_event_metadata_object: {
    table: 'WorkspaceEvent',
    definition: `CHECK ((jsonb_typeof(metadata) = 'object'::text))`,
  },
  workspace_name_valid: {
    table: 'Workspace',
    definition: `CHECK (((name = btrim(name)) AND ((char_length(name) >= 1) AND (char_length(name) <= 60))))`,
  },
};

export const EXPECTED_PARTIAL_INDEXES = {
  one_active_incident: {
    table: 'Incident',
    definition: `CREATE UNIQUE INDEX one_active_incident ON public."Incident" USING btree ("workspaceId", "assetId") WHERE (state <> 'RESOLVED'::"IncidentState")`,
  },
  one_address_without_port: {
    table: 'AssetAddress',
    definition: `CREATE UNIQUE INDEX one_address_without_port ON public."AssetAddress" USING btree ("workspaceId", "assetId", value) WHERE (port IS NULL)`,
  },
  one_open_invitation: {
    table: 'WorkspaceInvitation',
    definition: `CREATE UNIQUE INDEX one_open_invitation ON public."WorkspaceInvitation" USING btree ("workspaceId", email) WHERE (("acceptedAt" IS NULL) AND ("declinedAt" IS NULL) AND ("revokedAt" IS NULL))`,
  },
  one_primary_task: {
    table: 'Task',
    definition: `CREATE UNIQUE INDEX one_primary_task ON public."Task" USING btree ("workspaceId", "incidentId") WHERE (kind = 'PRIMARY'::"TaskKind")`,
  },
  one_root_location_name: {
    table: 'Location',
    definition: `CREATE UNIQUE INDEX one_root_location_name ON public."Location" USING btree ("workspaceId", "nameKey") WHERE ("parentId" IS NULL)`,
  },
  one_workspace_owner: {
    table: 'Membership',
    definition: `CREATE UNIQUE INDEX one_workspace_owner ON public."Membership" USING btree ("workspaceId") WHERE (role = 'OWNER'::"Role")`,
  },
};

export const EXPECTED_TRIGGERS = {
  asset_number_stable: {
    table: 'Asset',
    definition: `CREATE TRIGGER asset_number_stable BEFORE INSERT OR UPDATE OF "workspaceId", "inventoryNumber" ON public."Asset" FOR EACH ROW EXECUTE FUNCTION keep_asset_number()`,
  },
  asset_owner_can_work: {
    table: 'Asset',
    definition: `CREATE TRIGGER asset_owner_can_work BEFORE INSERT OR UPDATE OF "ownerId" ON public."Asset" FOR EACH ROW WHEN ((new."ownerId" IS NOT NULL)) EXECUTE FUNCTION require_working_member('ownerId')`,
  },
  asset_relationship_no_cycle: {
    table: 'AssetRelationship',
    definition: `CREATE TRIGGER asset_relationship_no_cycle BEFORE INSERT OR UPDATE ON public."AssetRelationship" FOR EACH ROW WHEN ((new.type = ANY (ARRAY['RUNS_ON'::"RelationshipType", 'PART_OF'::"RelationshipType"]))) EXECUTE FUNCTION reject_relationship_cycle()`,
  },
  asset_version_counts: {
    table: 'Asset',
    definition: `CREATE TRIGGER asset_version_counts BEFORE UPDATE ON public."Asset" FOR EACH ROW WHEN ((new.version <> (old.version + 1))) EXECUTE FUNCTION reject_change('Every change of an asset must add 1 to its version')`,
  },
  location_tree_valid: {
    table: 'Location',
    definition: `CREATE TRIGGER location_tree_valid BEFORE INSERT OR UPDATE OF "parentId" ON public."Location" FOR EACH ROW WHEN ((new."parentId" IS NOT NULL)) EXECUTE FUNCTION check_location_tree('6')`,
  },
  membership_keeps_owner: {
    table: 'Membership',
    definition: `CREATE CONSTRAINT TRIGGER membership_keeps_owner AFTER DELETE OR UPDATE ON public."Membership" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((old.role = 'OWNER'::"Role")) EXECUTE FUNCTION require_workspace_owner()`,
  },
  task_assignee_can_work: {
    table: 'Task',
    definition: `CREATE TRIGGER task_assignee_can_work BEFORE INSERT OR UPDATE OF "assigneeId" ON public."Task" FOR EACH ROW WHEN ((new."assigneeId" IS NOT NULL)) EXECUTE FUNCTION require_working_member('assigneeId')`,
  },
  workspace_counter_only_grows: {
    table: 'WorkspaceCounter',
    definition: `CREATE TRIGGER workspace_counter_only_grows BEFORE UPDATE ON public."WorkspaceCounter" FOR EACH ROW WHEN (((new."lastInventoryNumber" < old."lastInventoryNumber") OR (new."workspaceId" <> old."workspaceId"))) EXECUTE FUNCTION reject_change('The counter of a workspace can only grow')`,
  },
  workspace_counter_stays: {
    table: 'WorkspaceCounter',
    definition: `CREATE TRIGGER workspace_counter_stays BEFORE DELETE ON public."WorkspaceCounter" FOR EACH ROW EXECUTE FUNCTION reject_change('The counter of a workspace cannot be deleted')`,
  },
  workspace_event_append_only: {
    table: 'WorkspaceEvent',
    definition: `CREATE TRIGGER workspace_event_append_only BEFORE DELETE OR UPDATE OR TRUNCATE ON public."WorkspaceEvent" FOR EACH STATEMENT EXECUTE FUNCTION reject_workspace_event_change()`,
  },
  workspace_requires_owner: {
    table: 'Workspace',
    definition: `CREATE CONSTRAINT TRIGGER workspace_requires_owner AFTER INSERT ON public."Workspace" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_workspace_owner()`,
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
    else if (!match.valid) problems.push(`${kind} ${name} is not active for all rows`);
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
    -- Prisma sees partial indexes, but reports no difference for the other two.
    WHERE (i.indpred IS NOT NULL OR i.indexprs IS NOT NULL OR i.indnullsnotdistinct)
      AND rel.relnamespace = 'public'::regnamespace`);
  const triggers = await client.query(`
    SELECT t.tgname AS name, rel.relname AS table,
           pg_get_triggerdef(t.oid) AS definition, t.tgenabled = 'O' AS valid
    FROM pg_trigger t JOIN pg_class rel ON rel.oid = t.tgrelid
    WHERE NOT t.tgisinternal AND rel.relnamespace = 'public'::regnamespace`);
  return [
    ...compare('CHECK constraint', EXPECTED_CHECKS, checks.rows),
    ...compare('Index', EXPECTED_PARTIAL_INDEXES, indexes.rows),
    ...compare('Trigger', EXPECTED_TRIGGERS, triggers.rows),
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
  const insertWorkspace = `INSERT INTO "Workspace" (id, name) VALUES ($1, $2)`;
  const insertMember = `INSERT INTO "Membership" ("workspaceId", "userId", role) VALUES ($1, $2, $3)`;
  const insertEvent = `INSERT INTO "WorkspaceEvent" ("workspaceId", id, type, "actorId", "targetType", "targetId", metadata) VALUES ($1, $2, 'WORKSPACE_CREATED', $3, 'WORKSPACE', $1, $4)`;
  const insertCounter = `INSERT INTO "WorkspaceCounter" ("workspaceId", "lastInventoryNumber") VALUES ($1, $2)`;
  const insertAsset = `INSERT INTO "Asset" ("workspaceId", id, "inventoryNumber", name, type) VALUES ($1, $2, $3, $4, 'OTHER_SERVICE')`;
  const [owner, admin, viewer] = [randomUUID(), randomUUID(), randomUUID()];
  const now = new Date();

  const probeAssets = async () => {
    const second = randomUUID();
    await probe('number that was not reserved', 'asset_number_stable', insertAsset, [
      ...[workspace, second, 101, 'Probe'],
    ]);
    await probe('asset name with a space', 'asset_name_valid', insertAsset, [
      ...[workspace, second, 2, 'Probe '],
    ]);
    await client.query(insertAsset, [workspace, second, 2, 'Second']);
    await client.query(
      `UPDATE "Asset" SET "externalInventoryNumber" = 'X-1', "externalInventoryKey" = 'x-1', version = 2
       WHERE "workspaceId" = $1 AND id = $2`,
      [workspace, asset],
    );
    for (const [label, rule, change] of /** @type {[string, string | null, string][]} */ ([
      ['change without a new version', 'asset_version_counts', `name = 'New'`],
      ['another number', 'asset_number_stable', `"inventoryNumber" = 3, version = 2`],
      ['number of versions below 1', 'asset_counts_valid', `"specsVersion" = 0, version = 2`],
      ['empty description', 'asset_texts_valid', `description = '', version = 2`],
      [
        'external number without its key',
        'asset_external_number_valid',
        `"externalInventoryNumber" = 'X-1', version = 2`,
      ],
      [
        'external number of another asset',
        'Asset_workspaceId_externalInventoryKey_key',
        `"externalInventoryNumber" = 'x-1', "externalInventoryKey" = 'x-1', version = 2`,
      ],
      ['specifications as a list', 'asset_specs_valid', `specs = '[]', version = 2`],
      ['valid change', null, `description = 'New', specs = '{"cpu":"x"}', version = 2`],
    ])) {
      const sql = `UPDATE "Asset" SET ${change} WHERE "workspaceId" = $1 AND id = $2`;
      await probe(label, rule, sql, [workspace, second]);
    }

    const insertAddress = `INSERT INTO "AssetAddress" ("workspaceId", id, "assetId", kind, value, port, position) VALUES ($1, gen_random_uuid(), $2, $3::text::"AddressKind", $4, $5, $6)`;
    const [valid, details] = ['asset_address_valid', 'asset_address_details_valid'];
    for (const [
      label,
      rule,
      ...address
    ] of /** @type {[string, string | null, string, string, number | null, number][]} */ ([
      ['IPv6 address in another form', valid, 'IP', '2001:DB8::1', null, 0],
      ['text as an IP address', valid, 'IP', 'server', null, 0],
      ['MAC address in another form', valid, 'MAC', '08-00-2b-01-02-03', null, 0],
      ['host name in upper case', valid, 'HOSTNAME', 'Server', null, 0],
      ['URL with a password', valid, 'URL', 'https://a:b@probe.example.test/', null, 0],
      ['URL with another protocol', valid, 'URL', 'ftp://probe.example.test/', null, 0],
      ['URL with a port of its own', details, 'URL', 'https://probe.example.test/', 443, 0],
      ['twenty-first address', details, 'IP', '10.0.0.1', null, 20],
      ['IPv6 address', null, 'IP', '2001:db8::1', 443, 0],
      ['MAC address', null, 'MAC', '08:00:2b:01:02:03', null, 0],
      ['host name', null, 'HOSTNAME', 'server.example.test', null, 19],
      ['URL', null, 'URL', 'https://probe.example.test/a@b', null, 0],
    ])) {
      await probe(label, rule, insertAddress, [workspace, second, ...address]);
    }
    await client.query(insertAddress, [workspace, second, 'IP', '10.0.0.1', null, 0]);
    await probe('same address twice', 'one_address_without_port', insertAddress, [
      ...[workspace, second, 'IP', '10.0.0.1', null, 1],
    ]);

    const insertLocation = `INSERT INTO "Location" ("workspaceId", id, "parentId", name, "nameKey") VALUES ($1, $2, $3, $4, $5)`;
    const places = Array.from({ length: 6 }, () => randomUUID());
    for (const [index, id] of places.entries()) {
      await client.query(insertLocation, [workspace, id, places[index - 1] ?? null, 'P', 'p']);
    }
    await probe('second root with the same name', 'one_root_location_name', insertLocation, [
      ...[workspace, randomUUID(), null, 'P', 'p'],
    ]);
    await probe(
      'location name in upper case for comparisons',
      'location_name_valid',
      insertLocation,
      [...[workspace, randomUUID(), null, 'Q', 'Q']],
    );
    await probe('seventh level', 'location_max_depth', insertLocation, [
      ...[workspace, randomUUID(), places[5], 'P', 'p'],
    ]);
    const move = `UPDATE "Location" SET "parentId" = $3 WHERE "workspaceId" = $1 AND id = $2`;
    await probe('location inside of itself', 'location_no_cycle', move, [
      ...[workspace, places[1], places[3]],
    ]);
    await probe(
      'empty tag',
      'tag_name_valid',
      `INSERT INTO "Tag" ("workspaceId", id, name, "nameKey") VALUES ($1, gen_random_uuid(), '', '')`,
      [workspace],
    );

    const relate = `INSERT INTO "AssetRelationship" ("workspaceId", id, type, "sourceId", "targetId", "createdById") VALUES ($1, gen_random_uuid(), $2::text::"RelationshipType", $3, $4, $5)`;
    const [low, high] = [asset, second].sort();
    const [related, circle] = ['asset_relationship_valid', 'asset_relationship_no_cycle'];
    await client.query(relate, [workspace, 'RUNS_ON', low, high, owner]);
    await client.query(relate, [workspace, 'DEPENDS_ON', low, high, owner]);
    for (const [
      label,
      rule,
      type,
      from,
      to,
    ] of /** @type {[string, string | null, string, string, string][]} */ ([
      ['asset that depends on itself', related, 'DEPENDS_ON', low, low],
      ['second direction of a connection', related, 'CONNECTED_TO', high, low],
      ['connection', null, 'CONNECTED_TO', low, high],
      ['circle of hosts', circle, 'RUNS_ON', high, low],
      ['circle of dependencies', null, 'DEPENDS_ON', high, low],
    ])) {
      await probe(label, rule, relate, [workspace, type, from, to, owner]);
    }

    const count = `UPDATE "WorkspaceCounter" SET "lastInventoryNumber" = $2 WHERE "workspaceId" = $1`;
    await probe('counter that goes back', 'workspace_counter_only_grows', count, [workspace, 99]);
    await probe('counter that grows', null, count, [workspace, 101]);
    await probe(
      'deleted counter',
      'workspace_counter_stays',
      `DELETE FROM "WorkspaceCounter" WHERE "workspaceId" = $1`,
      [workspace],
    );
    await probe('negative counter', 'workspace_counter_valid', insertCounter, [randomUUID(), -1]);
  };

  await client.query('BEGIN');
  try {
    await client.query(insertWorkspace, [workspace, 'Probe']);
    for (const [person, role] of [
      [owner, 'OWNER'],
      [admin, 'ADMIN'],
      [viewer, 'VIEWER'],
    ]) {
      await client.query(insertUser, [person, `${person}@probe.example.test`]);
      await client.query(insertMember, [workspace, person, role]);
    }
    await client.query(insertEvent, [workspace, randomUUID(), owner, {}]);
    await client.query(insertCounter, [workspace, 100]);
    await client.query(insertAsset, [workspace, asset, 1, 'Probe']);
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

    for (const name of ['', ' Probe', 'x'.repeat(61)]) {
      await probe(`workspace name "${name}"`, 'workspace_name_valid', insertWorkspace, [
        randomUUID(),
        name,
      ]);
    }
    await probe('event with a text', 'workspace_event_metadata_object', insertEvent, [
      workspace,
      randomUUID(),
      owner,
      '"text"',
    ]);
    for (const sql of [
      'DELETE FROM "WorkspaceEvent" WHERE "workspaceId" = $1',
      `UPDATE "WorkspaceEvent" SET metadata = '{}' WHERE "workspaceId" = $1`,
    ]) {
      await probe('changed event', 'workspace_event_append_only', sql, [workspace]);
    }

    const assign = `INSERT INTO "Task" ("workspaceId", id, title, "assigneeId") VALUES ($1, gen_random_uuid(), 'Probe', $2)`;
    const own = `INSERT INTO "Asset" ("workspaceId", id, "inventoryNumber", name, type, "ownerId") VALUES ($1, gen_random_uuid(), 2, 'Probe', 'SERVER', $2)`;
    await probe('task of a viewer', 'task_assignee_can_work', assign, [workspace, viewer]);
    await probe('task of an admin', null, assign, [workspace, admin]);
    await probe('asset of a viewer', 'asset_owner_can_work', own, [workspace, viewer]);
    await probe('asset of an admin', null, own, [workspace, admin]);

    await probeAssets();

    const invite = `INSERT INTO "WorkspaceInvitation" ("workspaceId", id, email, role, "tokenDigest", "invitedById", "expiresAt") VALUES ($1, $2, $3, $4, ($2::uuid)::text, $5, now() + $6::interval)`;
    const [invitation, invited] = [randomUUID(), `${randomUUID()}@probe.example.test`];
    const values = [invitation, invited, 'MEMBER', owner, '1 day'];
    for (const [
      label,
      rule,
      position,
      value,
    ] of /** @type {[string, string, number, string][]} */ ([
      ['invited owner', 'invitation_never_owner', 2, 'OWNER'],
      ['invited address in upper case', 'invitation_email_normalized', 1, invited.toUpperCase()],
      ['invitation without a lifetime', 'invitation_expires_later', 4, '0 days'],
    ])) {
      await probe(label, rule, invite, [workspace, ...values.with(position, value)]);
    }
    await client.query(invite, [workspace, ...values]);
    const again = [workspace, ...values.with(0, randomUUID())];
    await probe('second open invitation', 'one_open_invitation', invite, again);
    await probe(
      'invitation with two outcomes',
      'invitation_one_outcome',
      `UPDATE "WorkspaceInvitation" SET "acceptedAt" = now(), "revokedAt" = now() WHERE "workspaceId" = $1`,
      [workspace],
    );
    await client.query(
      `UPDATE "WorkspaceInvitation" SET "declinedAt" = now() WHERE "workspaceId" = $1`,
      [workspace],
    );
    await probe('invitation after a declined one', null, invite, again);

    const member = `"Membership" WHERE "workspaceId" = $1 AND "userId" = $2`;
    const demote = `UPDATE "Membership" SET role = 'ADMIN' WHERE "workspaceId" = $1 AND "userId" = $2`;
    const promote = `UPDATE "Membership" SET role = 'OWNER' WHERE "workspaceId" = $1 AND "userId" = $2`;
    await probe('second owner', 'one_workspace_owner', promote, [workspace, admin]);
    await probe('owner is demoted before the transfer', null, demote, [workspace, owner]);
    // The triggers normally wait for the end of the transaction, which never comes here.
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    const noOwner = 'workspace_requires_owner';
    await probe('workspace without an owner', noOwner, insertWorkspace, [randomUUID(), 'Probe']);
    await probe('demoted owner', noOwner, demote, [workspace, owner]);
    await probe('removed owner', noOwner, `DELETE FROM ${member}`, [workspace, owner]);
    await probe('removed admin', null, `DELETE FROM ${member}`, [workspace, admin]);

    const second = [workspace, asset, randomUUID()];
    await probe('second active incident', 'one_active_incident', insertIncident, second);
    await client.query(resolve, [workspace, incident, now, now, now, 'Restored']);
    await probe('new incident after resolution', null, insertIncident, second);
  } finally {
    await client.query('ROLLBACK');
  }
  return problems;
}
