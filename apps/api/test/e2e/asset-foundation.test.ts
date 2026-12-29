import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { DatabaseClient } from '@nodewatch/db';
import { createDatabaseClient, reserveInventoryNumbers } from '@nodewatch/db';
import { TestServer } from '@nodewatch/db/testing';
import {
  ADDRESS_KINDS,
  ASSET_CRITICALITIES,
  ASSET_DEFAULTS,
  ASSET_ENVIRONMENTS,
  ASSET_EVENT_PERMISSIONS,
  ASSET_LIMITS,
  ASSET_STATUSES,
  ASSET_TYPES,
  checkAddress,
  checkExternalInventoryNumber,
  checkName,
  checkSpecs,
  nameKey,
  RELATIONSHIP_TYPES,
  SPEC_FIELDS,
  specFieldsOf,
  SPECS_VERSION,
  typesIn,
} from '@nodewatch/domain';

/**
 * The rules in `packages/domain` and in the database are written twice, because neither can use the
 * other. If they differ, a request passes the checks of the API and then fails in the database.
 */
let server: TestServer;
let db: DatabaseClient;
let workspaceId: string;

before(async () => {
  server = await TestServer.start();
  db = createDatabaseClient({
    connectionString: await server.createDatabase(),
    poolMax: 2,
    connectionTimeoutMs: 10_000,
    idleTimeoutMs: 10_000,
    statementTimeoutMs: 30_000,
    onConnectionError: () => {},
  });
  await db.$transaction(async (tx) => {
    const person = { email: 'o@example.test', firstName: 'O', lastName: 'O' };
    const { id: userId } = await tx.user.create({ data: person });
    ({ id: workspaceId } = await tx.workspace.create({ data: { name: 'W' } }));
    await tx.membership.create({ data: { workspaceId, userId, role: 'OWNER' } });
  });
});
after(async () => {
  await db.$disconnect();
  await server.stop();
});

const createAsset = () =>
  db.$transaction(async (tx) => {
    const inventoryNumber = await reserveInventoryNumbers(tx, workspaceId);
    return tx.asset.create({ data: { workspaceId, inventoryNumber, name: 'A', type: 'SERVER' } });
  });

test('the database and the definitions know the same values', async () => {
  const rows = await db.$queryRaw<{ name: string; values: string[] }[]>`
    SELECT t.typname::text AS name, array_agg(e.enumlabel::text) AS values
    FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid GROUP BY 1`;
  const values = new Map(rows.map((row) => [row.name, row.values.sort()]));
  for (const [name, definitions] of Object.entries({
    AssetType: ASSET_TYPES,
    AssetStatus: ASSET_STATUSES,
    AssetCriticality: ASSET_CRITICALITIES,
    AssetEnvironment: ASSET_ENVIRONMENTS,
    AddressKind: ADDRESS_KINDS,
    RelationshipType: RELATIONSHIP_TYPES,
  })) {
    assert.deepEqual(values.get(name), Object.keys(definitions).sort(), name);
  }
  const events = values
    .get('WorkspaceEventType')
    ?.filter((type) => /^(ASSET|RELATIONSHIP)_/.test(type));
  assert.deepEqual(events, Object.keys(ASSET_EVENT_PERMISSIONS).sort());
});

test('a new row has the defaults of the definitions', async () => {
  const { status, criticality, environment, specsVersion } = await createAsset();
  assert.deepEqual({ status, criticality, environment }, ASSET_DEFAULTS);
  assert.equal(specsVersion, SPECS_VERSION);
});

test('every address that the rules accept is accepted by the database, and stored as it is', async () => {
  // Random ones, with many zeros and the special beginnings, whose short forms are difficult.
  const groups = () =>
    Array.from({ length: 8 }, () => {
      const group = randomBytes(2).readUInt16BE();
      return (group % 3 === 0 ? group : group % 3 === 1 ? group % 16 : 0).toString(16);
    });
  const special = ['0:0:0:0:0:ffff', '0:0:0:0:0:0', '0:0:0:0:ffff:0', '64:ff9b:0:0:0:0'].flatMap(
    (start) =>
      ['0:0', '0:1', '0:2', '1:0', 'c000:201', 'ffff:ffff'].map((end) => `${start}:${end}`),
  );
  const inputs = [...special, ...Array.from({ length: 3000 }, () => groups().join(':'))];
  const stored = inputs.map((text) => checkAddress('IP', text).value ?? `refused ${text}`);
  const macs = Array.from({ length: 200 }, () => randomBytes(6).toString('hex').toUpperCase());
  const different = await db.$queryRaw<unknown[]>`
    SELECT input, stored, host(input::inet) AS expected
    FROM unnest(${inputs}::text[], ${stored}::text[]) AS a(input, stored)
    WHERE stored <> host(input::inet)
    UNION ALL
    SELECT input, stored, (input::macaddr)::text
    FROM unnest(${macs}::text[], ${macs.map((mac) => checkAddress('MAC', mac).value ?? '')}::text[])
      AS m(input, stored)
    WHERE stored <> (input::macaddr)::text`;
  assert.deepEqual(different, []);

  const texts = [
    ['HOSTNAME', 'Bücher.Example.'],
    ['HOSTNAME', `${'x'.repeat(63)}.${'y'.repeat(63)}.${'z'.repeat(63)}.${'a'.repeat(61)}`],
    ['HOSTNAME', '_dmarc.example.test'],
    ['URL', 'https://Пример.example/путь?q=ä b'.replace(' ', '%20')],
    ['URL', 'http://[::ffff:192.0.2.1]:8080/#x@y'],
    ['URL', `https://example.test/${'x'.repeat(1979)}`],
    ['IP', '::ffff:192.0.2.1'],
  ] as const;
  const { id: assetId } = await createAsset();
  for (const [position, [kind, text]] of texts.entries()) {
    const { value, problem } = checkAddress(kind, text);
    assert.ok(value !== undefined, `${text}: ${problem}`);
    await db.assetAddress.create({ data: { workspaceId, assetId, kind, value, position } });
  }
});

test('names that the rules accept are accepted by the database', async () => {
  // Every character of Unicode, except for halves of pairs.
  const all = Array.from({ length: 0x110000 }, (_, code) => code).filter(
    (code) => code !== 0 && (code < 0xd800 || code > 0xdfff),
  );
  const refused: string[] = [];
  for (let start = 0; start < all.length; start += 100_000) {
    const characters = all
      .slice(start, start + 100_000)
      .map((code) => `x${String.fromCodePoint(code)}x`)
      .filter((text) => checkName(text, 10).value === text);
    const keys = characters.map(nameKey);
    const rows = await db.$queryRaw<{ text: string }[]>`
      SELECT text FROM unnest(${characters}::text[], ${keys}::text[]) AS n(text, key)
      WHERE text ~ '[[:cntrl:]]' OR key <> lower(btrim(key)) OR key = ''`;
    refused.push(...rows.map(({ text }) => `U+${text.codePointAt(1)?.toString(16)}`));
  }
  assert.deepEqual(refused, []);
});

test('external numbers that the rules accept are accepted by the database', async () => {
  const characters = Array.from({ length: 0x110000 }, (_, code) => code)
    .filter((code) => code < 0xd800 || code > 0xdfff)
    .map((code) => checkExternalInventoryNumber(`0${String.fromCodePoint(code)}x`).value)
    .filter((checked) => checked !== null && checked !== undefined);
  const refused = await db.$queryRaw<{ number: string }[]>`
    SELECT number FROM unnest(${characters.map(({ number }) => number)}::text[],
      ${characters.map(({ key }) => key)}::text[]) AS n(number, key)
    WHERE number ~ '[[:cntrl:]]' OR key <> lower(btrim(key)) OR key = ''`;
  assert.deepEqual(refused, []);

  for (const text of ['000123', ' Инв–№ 15 ', '\u{1F4BB}'.repeat(100), '\uFDFA'.repeat(100)]) {
    const checked = checkExternalInventoryNumber(text).value;
    assert.ok(checked);
    const { id } = await createAsset();
    const { externalInventoryNumber } = await db.asset.update({
      where: { workspaceId_id: { workspaceId, id } },
      data: {
        externalInventoryNumber: checked.number,
        externalInventoryKey: checked.key,
        version: { increment: 1 },
      },
    });
    assert.equal(externalInventoryNumber, text.trim());
  }
});

test('the largest specifications of every type fit into the database', async () => {
  for (const type of (['HARDWARE', 'VIRTUAL', 'SERVICE'] as const).flatMap(typesIn)) {
    const fields = specFieldsOf(type);
    const input = Object.fromEntries(
      fields.map((name): [string, unknown] => {
        const field = SPEC_FIELDS[name];
        // A quotation mark takes two bytes in JSON, and the last character of Unicode four.
        if (field.kind === 'text') return [name, `"${'\u{10FFFD}'.repeat(field.maxLength - 1)}`];
        if (field.kind === 'number') return [name, field.max];
        return [name, field.kind === 'choice' ? 'OTHER' : false];
      }),
    );
    const { specs, errors } = checkSpecs(fields, input);
    assert.deepEqual(errors, [], type);
    const { id } = await createAsset();
    const stored = await db.asset.update({
      where: { workspaceId_id: { workspaceId, id } },
      data: { type, specs: { ...specs }, version: { increment: 1 } },
    });
    assert.deepEqual(stored.specs, input, type);
  }
});

test('the limits of the rules are those of the database', async () => {
  const { id: assetId } = await createAsset();
  const address = (position: number) =>
    db.assetAddress.create({
      data: { workspaceId, assetId, kind: 'IP', value: `10.0.1.${position}`, position },
    });
  await address(ASSET_LIMITS.addresses - 1);
  await assert.rejects(address(ASSET_LIMITS.addresses), /asset_address_details_valid/);

  let parentId: string | null = null;
  const location = (name: string, parent: string | null): Promise<{ id: string }> =>
    db.location.create({ data: { workspaceId, name, nameKey: nameKey(name), parentId: parent } });
  for (let level = 1; level <= ASSET_LIMITS.locationLevels; level += 1) {
    ({ id: parentId } = await location(`Level ${level}`, parentId));
  }
  await assert.rejects(location('Too deep', parentId), /6 levels at most/);

  const longest = (length: number) => 'ü'.repeat(length);
  await location(longest(ASSET_LIMITS.locationName), null);
  await assert.rejects(location(longest(ASSET_LIMITS.locationName + 1), null));
  const tag = (name: string) => db.tag.create({ data: { workspaceId, name, nameKey: name } });
  await tag(longest(ASSET_LIMITS.tagName));
  await assert.rejects(tag(longest(ASSET_LIMITS.tagName + 1)), /tag_name_valid/);

  const texts = (extra: number) => ({
    name: longest(ASSET_LIMITS.name + extra),
    description: longest(ASSET_LIMITS.description + extra),
    manufacturer: longest(ASSET_LIMITS.identification + extra),
    model: longest(ASSET_LIMITS.identification + extra),
    serialNumber: longest(ASSET_LIMITS.identification + extra),
  });
  const update = (data: Partial<ReturnType<typeof texts>>) =>
    db.asset.update({
      where: { workspaceId_id: { workspaceId, id: assetId } },
      data: { ...data, version: { increment: 1 } },
    });
  await update(texts(0));
  for (const [field, text] of Object.entries(texts(1))) {
    await assert.rejects(update({ [field]: text }), /asset_(name|texts)_valid/, field);
  }
});
