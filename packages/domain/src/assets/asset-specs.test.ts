import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkSpecs,
  readSpecs,
  SPEC_FIELDS,
  type SpecField,
  SPECS_VERSION,
} from './asset-specs.js';
import { specFieldsOf, typesIn } from './asset-types.js';

const ALL = Object.keys(SPEC_FIELDS) as SpecField[];

/** A value of every field at its limit. */
const LARGEST: Record<string, unknown> = Object.fromEntries(
  ALL.map((name): [string, unknown] => {
    const field = SPEC_FIELDS[name];
    if (field.kind === 'text') return [name, '\u{10FFFD}'.repeat(field.maxLength)];
    if (field.kind === 'number') return [name, field.max];
    return [name, field.kind === 'choice' ? 'OTHER' : true];
  }),
);

test('valid values are kept, and empty ones are left out', () => {
  const input = {
    cpu: '  Xeon ',
    cpuCores: 16,
    architecture: 'ARM64',
    memoryGb: 0.5,
    osVersion: '',
  };
  assert.deepEqual(checkSpecs(ALL, { ...input, storageGb: null, printsInColor: false }), {
    specs: {
      cpu: 'Xeon',
      cpuCores: 16,
      architecture: 'ARM64',
      memoryGb: 0.5,
      printsInColor: false,
    },
    errors: [],
  });
  assert.deepEqual(checkSpecs(ALL, LARGEST), { specs: LARGEST, errors: [] });
});

for (const type of (['HARDWARE', 'VIRTUAL', 'SERVICE'] as const).flatMap(typesIn)) {
  test(`${type} accepts its own fields up to the limit, and no others`, () => {
    const fields = specFieldsOf(type);
    const own = Object.fromEntries(fields.map((name) => [name, LARGEST[name]]));
    const { specs, errors } = checkSpecs(fields, LARGEST);
    assert.deepEqual(specs, own);
    assert.deepEqual(
      errors.map(({ field }) => field).sort(),
      ALL.filter((name) => !fields.includes(name))
        .map((name) => `specs.${name}`)
        .sort(),
    );
    assert.deepEqual(checkSpecs(fields, own), { specs: own, errors: [] });
    assert.deepEqual(readSpecs(own, SPECS_VERSION), { specs: own, ignored: [] });
    // PostgreSQL adds a space after each colon and comma.
    const size = Buffer.byteLength(JSON.stringify(specs)) + 2 * ALL.length;
    assert.ok(size <= 8192, `${type} needs ${size} bytes`);
  });
}

for (const [name, value, message] of [
  ['cpuCores', 1.5, /whole number/],
  ['cpuCores', 0, /between 1 and 4096/],
  ['cpuCores', '8', /must be a number/],
  ['memoryGb', Number.NaN, /must be a number/],
  ['memoryGb', Infinity, /must be a number/],
  ['memoryGb', -1, /between/],
  ['memoryGb', 1.23456, /3 digits/],
  ['cpu', 7, /must be a text/],
  ['cpu', 'x'.repeat(201), /at most 200/],
  ['cpu', { nested: true }, /must be a text/],
  ['cpu', 'half a pair \ud800', /control characters/],
  ['image', 'https://user:pw@registry.test/x', /password/],
  ['architecture', 'arm64', /must be one of/],
  ['architecture', 'toString', /must be one of/],
  ['printsInColor', 'yes', /true or false/],
  ['password', 'x', /not a known field/],
  ['constructor', 'x', /not a known field/],
] as const) {
  test(`${name} refuses ${JSON.stringify(value)}`, () => {
    const { specs, errors } = checkSpecs(ALL, { [name]: value });
    assert.deepEqual(specs, {});
    assert.equal(errors.length, 1);
    assert.equal(errors[0]?.field, `specs.${name}`);
    assert.match(errors[0]?.messages[0] ?? '', message);
  });
}

test('a prototype in a request does not become one', () => {
  const { errors } = checkSpecs(ALL, JSON.parse('{"__proto__":{"cpu":"x"}}'));
  assert.equal(errors[0]?.field, 'specs.__proto__');
});

test('fields of other types are refused, but can be emptied', () => {
  const fields = specFieldsOf('WEBSITE');
  assert.match(checkSpecs(fields, { memoryGb: 8 }).errors[0]?.messages[0] ?? '', /not used/);
  assert.deepEqual(checkSpecs(fields, { memoryGb: null, software: 'nginx' }), {
    specs: { software: 'nginx' },
    errors: [],
  });
});

test('anything but an object is refused', () => {
  for (const input of [null, [], 'x', 1, undefined]) {
    assert.equal(checkSpecs(ALL, input).errors[0]?.field, 'specs');
  }
});

test('stored specifications stay readable when the definitions change', () => {
  assert.equal(SPECS_VERSION, 1);
  const stored = { cpu: 'Xeon', memoryGb: 9_999_999, retired: 'x' };
  assert.deepEqual(readSpecs(stored, 1), {
    specs: { cpu: 'Xeon' },
    ignored: ['memoryGb', 'retired'],
  });
  // A process that is older than the row must not fail either.
  assert.deepEqual(readSpecs({ cpu: 'Xeon' }, 9), { specs: { cpu: 'Xeon' }, ignored: [] });
});

test('older versions go through every later step, and newer ones only through theirs', () => {
  const upgrades = [
    ({ memoryMb, ...rest }: Record<string, unknown>) => ({
      ...rest,
      ...(typeof memoryMb === 'number' && { memoryGb: memoryMb / 1024 }),
    }),
    ({ os, ...rest }: Record<string, unknown>) => ({
      ...rest,
      ...(os ? { operatingSystem: os } : {}),
    }),
  ];
  assert.deepEqual(readSpecs({ memoryMb: 2048, os: 'Debian' }, 1, upgrades).specs, {
    memoryGb: 2,
    operatingSystem: 'Debian',
  });
  assert.deepEqual(readSpecs({ memoryGb: 2, os: 'Debian' }, 2, upgrades).specs, {
    memoryGb: 2,
    operatingSystem: 'Debian',
  });
  assert.deepEqual(readSpecs({ memoryGb: 2 }, 3, upgrades).specs, { memoryGb: 2 });
});
