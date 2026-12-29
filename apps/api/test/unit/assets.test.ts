import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, test } from 'node:test';
import type { Type } from '@nestjs/common';
import {
  ASSET_TYPES,
  type AssetState,
  permissionsOf,
  SPEC_FIELDS,
  type SpecFieldDefinition,
  specFieldsOf,
} from '@nodewatch/domain';
import type { AssetType, FieldError } from '@nodewatch/shared';
import { ApiException } from '../../src/common/errors/api-exception.js';
import { encodeCursor } from '../../src/common/pagination.js';
import { RequestValidationPipe } from '../../src/common/validation/request-validation.pipe.js';
import { applyInput, type AssetInput, newAsset } from '../../src/modules/assets/asset-input.js';
import { AssetQueryDto } from '../../src/modules/assets/asset-query.dto.js';
import { pageOf } from '../../src/modules/assets/asset-query.js';
import { CreateAssetDto, UpdateAssetDto } from '../../src/modules/assets/asset-request.dto.js';

const parse = async <Dto>(metatype: Type<Dto>, value: unknown, type: 'body' | 'query' = 'body') =>
  (await new RequestValidationPipe().transform(value, { type, metatype })) as Dto;

const isInvalid = (field: string) => (error: unknown) =>
  error instanceof ApiException &&
  error.getStatus() === 400 &&
  !!error.errors?.some((problem) => problem.field.startsWith(field));

const example = (definition: SpecFieldDefinition): unknown =>
  ({
    text: 'Text',
    number: definition.kind === 'number' ? definition.max : 0,
    choice: definition.kind === 'choice' ? Object.keys(definition.options)[0] : '',
    'yes-no': false,
  })[definition.kind];

const server: AssetState = {
  ...newAsset('SERVER'),
  name: 'Server',
  manufacturer: 'Dell',
  specs: { memoryGb: 64, osVersion: '12' },
  addresses: [{ kind: 'IP', value: '192.0.2.1', port: null, label: null }],
};
const fieldsOf = (errors: FieldError[]) => errors.map(({ field }) => field);

describe('applying a request to an asset', () => {
  test('what is left out stays, null and an empty text remove a value', () => {
    assert.deepEqual(applyInput(server, {}).state, server);
    const { state, errors } = applyInput(server, {
      manufacturer: '  ',
      specs: { osVersion: null },
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(state, { ...server, manufacturer: null, specs: { memoryGb: 64 } });
    assert.equal(applyInput(server, { manufacturer: null }).state.manufacturer, null);
  });

  test('every type accepts all of its fields and refuses all others', () => {
    for (const type of Object.keys(ASSET_TYPES) as AssetType[]) {
      const own = specFieldsOf(type);
      const all = Object.entries<SpecFieldDefinition>(SPEC_FIELDS);
      const specs = Object.fromEntries(
        all.filter(([name]) => own.includes(name as never)).map(([name, d]) => [name, example(d)]),
      );
      const accepted = applyInput(newAsset(type), { name: 'A', specs });
      assert.deepEqual([accepted.errors, accepted.state.specs], [[], specs], type);
      for (const [name, definition] of all.filter(([field]) => !own.includes(field as never))) {
        const { errors } = applyInput(newAsset(type), {
          name: 'A',
          specs: { [name]: example(definition) },
        });
        assert.deepEqual(fieldsOf(errors), [`specs.${name}`], `${type} ${name}`);
      }
    }
  });

  test('all problems are reported together', () => {
    const address = { kind: 'IP', value: 'x', port: null, label: null } as const;
    const { errors } = applyInput(newAsset('WEBSITE'), {
      name: ' ',
      description: 'x'.repeat(2001),
      serialNumber: '1',
      externalInventoryNumber: 'x'.repeat(101),
      specs: { memoryGb: 1, invented: 1 },
      addresses: [address],
    });
    assert.deepEqual(fieldsOf(errors).sort(), [
      'addresses.0.value',
      'description',
      'externalInventoryNumber',
      'name',
      'serialNumber',
      'specs.invented',
      'specs.memoryGb',
    ]);
  });

  test('another type names the values that it does not have, unless the request empties them', () => {
    const change = applyInput(server, { type: 'WEBSITE' });
    assert.deepEqual(change.errors, []);
    assert.deepEqual(change.unsupported.sort(), [
      'manufacturer',
      'specs.memoryGb',
      'specs.osVersion',
    ]);
    const emptied = applyInput(server, {
      type: 'WEBSITE',
      manufacturer: null,
      specs: { memoryGb: null, osVersion: null, software: 'nginx' },
    });
    assert.deepEqual([emptied.errors, emptied.unsupported], [[], []]);
    assert.deepEqual(emptied.state.specs, { software: 'nginx' });
  });

  test('names that every object has are no fields', () => {
    const specs = JSON.parse('{"__proto__": 1, "constructor": 1, "toString": 1}') as object;
    const { errors, state } = applyInput(server, { specs });
    assert.equal(errors.length, 3);
    assert.deepEqual(state.specs, server.specs);
  });

  test('the key follows the number, and only when the request contains one', () => {
    const key = (input: AssetInput) => applyInput(server, input).externalInventoryKey;
    assert.equal(key({}), undefined);
    assert.equal(key({ externalInventoryNumber: null }), null);
    assert.ok(key({ externalInventoryNumber: 'Inv-007' }));
    assert.equal(
      key({ externalInventoryNumber: 'Inv-007' }),
      key({ externalInventoryNumber: ' INV-007 ' }),
    );
  });
});

describe('the shape of a request', () => {
  const id = randomUUID();
  const minimal = { id, name: 'A', type: 'SERVER' };

  test('a minimal request is enough, and IDs become lower case', async () => {
    assert.equal((await parse(CreateAssetDto, { ...minimal, id: id.toUpperCase() })).id, id);
  });

  const invalid: [string, Record<string, unknown>][] = [
    ['id', { id: 'x' }],
    ['id', { id: undefined }],
    ['name', { name: undefined }],
    ['name', { name: 7 }],
    ['type', { type: 'TOASTER' }],
    ['type', { type: 'toString' }],
    ['status', { status: null }],
    ['criticality', { criticality: null }],
    ['environment', { environment: 'HOME' }],
    ['specs', { specs: null }],
    ['specs', { specs: [] }],
    ['specs', { specs: 'x' }],
    ['addresses', { addresses: null }],
    ['addresses', { addresses: [null] }],
    ['addresses', { addresses: ['192.0.2.1'] }],
    ['addresses.0.port', { addresses: [{ kind: 'IP', value: '192.0.2.1', port: '80' }] }],
    ['addresses.0.monitor', { addresses: [{ kind: 'IP', value: '192.0.2.1', monitor: true }] }],
    ['addresses', { addresses: Array(21).fill({ kind: 'IP', value: '192.0.2.1' }) }],
    ['tagIds', { tagIds: [id, id.toUpperCase()] }],
    ['tagIds', { tagIds: ['x'] }],
    ['responsibleId', { responsibleId: '' }],
    ['locationId', { locationId: 'x' }],
    // Never decided by a client.
    ...[
      ...['workspaceId', 'inventoryNumber', 'externalInventoryKey', 'createdById', 'createdAt'],
      ...['updatedAt', 'archivedAt', 'statusChangedAt', 'specsVersion', 'ownerId', 'version'],
    ].map((field): [string, Record<string, unknown>] => [field, { [field]: 1 }]),
  ];
  for (const [field, change] of invalid) {
    test(`${JSON.stringify(change).slice(0, 60)} is refused`, async () => {
      await assert.rejects(parse(CreateAssetDto, { ...minimal, ...change }), isInvalid(field));
    });
  }

  test('a change needs a version, and cannot empty what every asset has', async () => {
    await assert.rejects(parse(UpdateAssetDto, { name: 'A' }), isInvalid('version'));
    for (const version of [0, 1.5, '1', null, 2 ** 31]) {
      await assert.rejects(parse(UpdateAssetDto, { version }), isInvalid('version'));
    }
    for (const field of ['name', 'type', 'status', 'criticality', 'specs', 'addresses', 'tagIds']) {
      await assert.rejects(parse(UpdateAssetDto, { version: 1, [field]: null }), isInvalid(field));
    }
    for (const field of ['id', 'inventoryNumber', 'createdById', 'archivedAt']) {
      await assert.rejects(parse(UpdateAssetDto, { version: 1, [field]: 1 }), isInvalid(field));
    }
    const { environment } = await parse(UpdateAssetDto, { version: 1, environment: null });
    assert.equal(environment, null);
  });
});

describe('the parameters of a list', () => {
  const query = (value: Record<string, unknown>) => parse(AssetQueryDto, value, 'query');

  test('one value and several values become a list', async () => {
    assert.deepEqual((await query({ type: 'SERVER' })).type, ['SERVER']);
    assert.deepEqual((await query({ type: ['SERVER', 'LAPTOP'] })).type, ['SERVER', 'LAPTOP']);
    const { limit, archived } = await query({ limit: '7', archived: 'false' });
    assert.deepEqual([limit, archived], [7, false]);
  });

  for (const [field, value] of [
    ['limit', '0'],
    ['limit', '101'],
    ['limit', 'x'],
    ['type', 'TOASTER'],
    ['type', ['SERVER', 'SERVER']],
    ['status', ''],
    ['archived', '1'],
    ['archived', ['true', 'false']],
    ['responsible', 'somebody'],
    ['location', 'x'],
    ['tag', 'x'],
    ['sort', 'serialNumber'],
    ['sort', 'externalInventoryNumber'],
    ['direction', 'up'],
    ['cursor', ''],
    ['search', 'x'.repeat(101)],
    ['search', 'a\u0000b'],
    ['search', 'a\ud800b'],
    ['search', ['a', 'b']],
    ['search', { a: 'b' }],
    ['includeSecrets', 'true'],
  ] as const) {
    test(`${field}=${JSON.stringify(value).slice(0, 30)} is refused`, async () => {
      await assert.rejects(query({ [field]: value }), isInvalid(field));
    });
  }
});

describe('cursors', () => {
  const workspaceId = randomUUID();
  const permissions = permissionsOf('VIEWER');
  const row = {
    ...{ id: randomUUID(), name: 'Server', inventoryNumber: 7, criticality: 'HIGH' },
    updatedAt: new Date(),
  } as never;
  const page = (query: Parameters<typeof pageOf>[1], workspace = workspaceId) =>
    pageOf(workspace, query, permissions);

  test('each belongs to one workspace, order and set of filters', () => {
    const cursor = page({ search: 'web' }).cursorAfter(row);
    page({ search: 'web', cursor });
    // The defaults, written out.
    page({ search: 'web', sort: 'name', direction: 'asc', limit: 3, cursor });
    for (const query of [
      {},
      { search: 'wet' },
      { search: 'web', archived: true },
      { search: 'web', direction: 'desc' },
      { search: 'web', sort: 'updatedAt' },
    ] as const) {
      assert.throws(() => page({ ...query, cursor }), isInvalid('cursor'), JSON.stringify(query));
    }
    assert.throws(() => page({ search: 'web', cursor }, randomUUID()), isInvalid('cursor'));
  });

  test('a cursor does not repeat the search', () => {
    const cursor = page({ search: 'secret text' }).cursorAfter(row);
    assert.doesNotMatch(Buffer.from(cursor, 'base64url').toString(), /secret/);
  });

  test('changed values are refused before they reach the database', () => {
    for (const [sort, value] of [
      ['inventoryNumber', '1; DROP TABLE "Asset"'],
      ['inventoryNumber', '99999999999'],
      ['updatedAt', 'yesterday'],
      ['updatedAt', '0000-01-01T00:00:00.000Z'],
      ['updatedAt', '2026-02-30T00:00:00.000Z'],
      ['updatedAt', '2026-01-01'],
      ['updatedAt', '+275760-09-13T00:00:00.000Z'],
      ['criticality', 'EXTREME'],
      ['criticality', 'constructor'],
    ] as const) {
      const position = JSON.parse(
        Buffer.from(page({ sort }).cursorAfter(row), 'base64url').toString(),
      ) as string[];
      const changed = encodeCursor(position.with(1, value));
      assert.throws(() => page({ sort, cursor: changed }), isInvalid('cursor'), value);
    }
  });
});
