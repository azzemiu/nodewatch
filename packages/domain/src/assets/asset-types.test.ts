import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AssetType } from '@nodewatch/shared';
import { SPEC_FIELDS } from './asset-specs.js';
import {
  ASSET_CATEGORIES,
  ASSET_TYPES,
  assetTypeDefinition,
  categoryOf,
  DEVICE_FIELDS,
  specFieldsOf,
  technicalFieldsOf,
  typesIn,
  unsupportedFields,
} from './asset-types.js';

const TYPES = Object.keys(ASSET_TYPES) as AssetType[];

const DEVICE = 'manufacturer model serialNumber';
const COMPUTE = 'cpu cpuCores architecture memoryGb storageGb';
const SYSTEM = 'operatingSystem osVersion';
const SOFTWARE = 'software softwareVersion';
const HOSTING = 'provider region';
/** Category, usual address and fields of all types, written out to notice every change. */
const EXPECTED: Record<AssetType, [string, string, ...string[]]> = {
  SERVER: ['HARDWARE', 'HOSTNAME', DEVICE, SYSTEM, COMPUTE],
  DESKTOP: ['HARDWARE', 'HOSTNAME', DEVICE, SYSTEM, COMPUTE],
  LAPTOP: ['HARDWARE', 'HOSTNAME', DEVICE, SYSTEM, COMPUTE],
  ROUTER: ['HARDWARE', 'IP', DEVICE, 'firmwareVersion portCount'],
  SWITCH: ['HARDWARE', 'IP', DEVICE, 'firmwareVersion portCount'],
  FIREWALL: ['HARDWARE', 'IP', DEVICE, 'firmwareVersion portCount'],
  ACCESS_POINT: ['HARDWARE', 'IP', DEVICE, 'firmwareVersion'],
  PRINTER: ['HARDWARE', 'IP', DEVICE, 'firmwareVersion printTechnology printsInColor'],
  CAMERA: ['HARDWARE', 'IP', DEVICE, 'firmwareVersion'],
  STORAGE: ['HARDWARE', 'IP', DEVICE, SYSTEM, 'storageGb firmwareVersion'],
  UPS: ['HARDWARE', 'IP', DEVICE, 'firmwareVersion capacityVa'],
  OTHER_HARDWARE: ['HARDWARE', 'IP', DEVICE, SYSTEM, COMPUTE, 'firmwareVersion'],
  VIRTUAL_MACHINE: ['VIRTUAL', 'HOSTNAME', SYSTEM, COMPUTE, HOSTING],
  CONTAINER: ['VIRTUAL', 'HOSTNAME', 'image', SOFTWARE, 'cpuCores memoryGb'],
  KUBERNETES_CLUSTER: ['VIRTUAL', 'HOSTNAME', 'softwareVersion nodeCount', HOSTING],
  CLOUD_INSTANCE: ['VIRTUAL', 'HOSTNAME', SYSTEM, COMPUTE, HOSTING],
  OTHER_VIRTUAL: ['VIRTUAL', 'HOSTNAME', SYSTEM, SOFTWARE, COMPUTE, HOSTING],
  WEBSITE: ['SERVICE', 'URL', SOFTWARE, HOSTING],
  API: ['SERVICE', 'URL', SOFTWARE, 'apiStyle', HOSTING],
  DATABASE: ['SERVICE', 'HOSTNAME', SOFTWARE, 'storageGb', HOSTING],
  APPLICATION: ['SERVICE', 'URL', SOFTWARE, HOSTING],
  DNS: ['SERVICE', 'IP', SOFTWARE, HOSTING],
  MAIL: ['SERVICE', 'HOSTNAME', SOFTWARE, HOSTING],
  WORKER: ['SERVICE', 'HOSTNAME', SOFTWARE, HOSTING],
  OTHER_SERVICE: ['SERVICE', 'URL', SOFTWARE, HOSTING],
};

test('every type has exactly the approved fields', () => {
  for (const type of TYPES) {
    const [category, address, ...fields] = EXPECTED[type];
    assert.equal(categoryOf(type), category, type);
    assert.equal(assetTypeDefinition(type).address, address, type);
    assert.deepEqual(technicalFieldsOf(type).sort(), fields.join(' ').split(' ').sort(), type);
  }
});

test('every type has a label, one category, and each field once', () => {
  assert.equal(TYPES.length, 25);
  assert.equal(new Set(TYPES.map((type) => ASSET_TYPES[type].label)).size, TYPES.length);
  for (const type of TYPES) {
    const { label, main } = assetTypeDefinition(type);
    const fields = technicalFieldsOf(type);
    assert.ok(label && main.length > 0, type);
    assert.equal(new Set(fields).size, fields.length, `${type} offers a field twice`);
  }
});

test('the categories contain every type exactly once', () => {
  const categories = Object.keys(ASSET_CATEGORIES) as (keyof typeof ASSET_CATEGORIES)[];
  assert.deepEqual(categories.flatMap(typesIn).sort(), [...TYPES].sort());
  for (const category of categories) {
    const isGeneral = (type: AssetType) => type.startsWith('OTHER_');
    assert.equal(typesIn(category).filter(isGeneral).length, 1, `${category} has a general type`);
  }
  assert.equal(categoryOf('LAPTOP'), 'HARDWARE');
  assert.equal(categoryOf('CONTAINER'), 'VIRTUAL');
  assert.equal(categoryOf('DATABASE'), 'SERVICE');
});

test('every defined field is offered by a type, and only hardware has a serial number', () => {
  const offered = new Set(TYPES.flatMap(technicalFieldsOf));
  const defined = [...Object.keys(DEVICE_FIELDS), ...Object.keys(SPEC_FIELDS)];
  assert.deepEqual([...offered].sort(), defined.sort());
  for (const type of TYPES) {
    const isHardware = categoryOf(type) === 'HARDWARE';
    assert.equal(technicalFieldsOf(type).includes('serialNumber'), isHardware, type);
    assert.ok(!specFieldsOf(type).some((field) => field in DEVICE_FIELDS));
  }
});

test('a change of the type names the fields that would be lost', () => {
  assert.deepEqual(unsupportedFields('WEBSITE', ['serialNumber', 'memoryGb', 'software']), [
    'serialNumber',
    'memoryGb',
  ]);
  assert.deepEqual(unsupportedFields('LAPTOP', ['serialNumber', 'memoryGb']), []);
});
