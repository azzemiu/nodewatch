import type { AddressKind, AssetCategory, AssetType } from '@nodewatch/shared';
import type { SpecField } from './asset-specs.js';

export const ASSET_CATEGORIES = {
  HARDWARE: 'Hardware',
  VIRTUAL: 'Virtual',
  SERVICE: 'Applications and services',
} as const satisfies Record<AssetCategory, string>;

/** Technical fields that are columns, because people search for them. */
export const DEVICE_FIELDS = {
  manufacturer: 'Manufacturer',
  model: 'Model',
  serialNumber: 'Serial number',
} as const;

export type DeviceField = keyof typeof DEVICE_FIELDS;
/** A field that only some types have. */
export type TechnicalField = DeviceField | SpecField;

export interface AssetTypeDefinition {
  label: string;
  category: AssetCategory;
  /** What the first address of this type usually is. Every type may have every kind of address. */
  address: AddressKind;
  /** Offered at once, in this order. */
  main: readonly TechnicalField[];
  /** Offered behind "More details". A field that is in neither list is refused for this type. */
  more: readonly TechnicalField[];
}

const DEVICE = ['manufacturer', 'model', 'serialNumber'] as const;
const COMPUTE = ['cpu', 'cpuCores', 'architecture', 'memoryGb', 'storageGb'] as const;
const SYSTEM = ['operatingSystem', 'osVersion'] as const;
const SOFTWARE = ['software', 'softwareVersion'] as const;
const HOSTING = ['provider', 'region'] as const;

const hardware = (
  label: string,
  main: readonly TechnicalField[],
  more: readonly TechnicalField[] = [],
): AssetTypeDefinition => ({ label, category: 'HARDWARE', address: 'IP', main, more });
const virtual = (
  label: string,
  main: readonly TechnicalField[],
  more: readonly TechnicalField[] = [],
): AssetTypeDefinition => ({ label, category: 'VIRTUAL', address: 'HOSTNAME', main, more });
const service = (
  label: string,
  address: AddressKind,
  more: readonly TechnicalField[] = [],
): AssetTypeDefinition => ({
  label,
  category: 'SERVICE',
  address,
  main: SOFTWARE,
  more: [...more, ...HOSTING],
});

const computer = (label: string) =>
  hardware(label, ['manufacturer', 'model', ...SYSTEM], ['serialNumber', ...COMPUTE]);
const network = (label: string, more: readonly TechnicalField[] = ['portCount']) =>
  hardware(label, ['manufacturer', 'model'], ['serialNumber', 'firmwareVersion', ...more]);

/**
 * The only description of the types. The database has an enum with the same values, and a test
 * compares both. To add a type, extend `AssetType` in `packages/shared`, this list, and the enum with
 * a migration. Never give a value another meaning.
 */
export const ASSET_TYPES = {
  SERVER: { ...computer('Physical server'), address: 'HOSTNAME' },
  DESKTOP: { ...computer('Desktop computer'), address: 'HOSTNAME' },
  LAPTOP: { ...computer('Laptop'), address: 'HOSTNAME' },
  ROUTER: network('Router'),
  SWITCH: network('Switch'),
  FIREWALL: network('Firewall'),
  ACCESS_POINT: network('Access point', []),
  PRINTER: network('Printer', ['printTechnology', 'printsInColor']),
  CAMERA: network('Camera', []),
  STORAGE: hardware(
    'Storage',
    ['manufacturer', 'model', 'storageGb'],
    ['serialNumber', ...SYSTEM, 'firmwareVersion'],
  ),
  UPS: network('Power supply (UPS)', ['capacityVa']),
  OTHER_HARDWARE: hardware('Other hardware', DEVICE, [...COMPUTE, ...SYSTEM, 'firmwareVersion']),
  VIRTUAL_MACHINE: virtual('Virtual machine', SYSTEM, [...COMPUTE, ...HOSTING]),
  CONTAINER: virtual('Container', ['image'], [...SOFTWARE, 'cpuCores', 'memoryGb']),
  KUBERNETES_CLUSTER: virtual('Kubernetes cluster', ['softwareVersion', 'nodeCount'], HOSTING),
  CLOUD_INSTANCE: virtual('Cloud instance', HOSTING, [...SYSTEM, ...COMPUTE]),
  OTHER_VIRTUAL: virtual('Other virtual asset', SYSTEM, [...SOFTWARE, ...COMPUTE, ...HOSTING]),
  WEBSITE: service('Website', 'URL'),
  API: service('API', 'URL', ['apiStyle']),
  DATABASE: service('Database', 'HOSTNAME', ['storageGb']),
  APPLICATION: service('Application', 'URL'),
  DNS: service('DNS service', 'IP'),
  MAIL: service('Mail service', 'HOSTNAME'),
  WORKER: service('Background worker', 'HOSTNAME'),
  OTHER_SERVICE: service('Other service', 'URL'),
} as const satisfies Record<AssetType, AssetTypeDefinition>;

export const assetTypeDefinition = (type: AssetType): AssetTypeDefinition => ASSET_TYPES[type];

export const categoryOf = (type: AssetType): AssetCategory => ASSET_TYPES[type].category;

/** For filters by category, which is not stored. */
export function typesIn(category: AssetCategory): AssetType[] {
  return (Object.keys(ASSET_TYPES) as AssetType[]).filter((type) => categoryOf(type) === category);
}

const isDeviceField = (field: TechnicalField): field is DeviceField =>
  Object.hasOwn(DEVICE_FIELDS, field);

/** Everything that this type offers, in the order of the form. */
export function technicalFieldsOf(type: AssetType): TechnicalField[] {
  const { main, more } = assetTypeDefinition(type);
  return [...main, ...more];
}

export function specFieldsOf(type: AssetType): SpecField[] {
  return technicalFieldsOf(type).filter((field) => !isDeviceField(field));
}

/**
 * Which filled fields the type does not have. A change of the type is refused while there are any,
 * because removing them silently would lose data and keeping them would hide it.
 */
export function unsupportedFields(
  type: AssetType,
  filled: readonly TechnicalField[],
): TechnicalField[] {
  const offered = technicalFieldsOf(type);
  return filled.filter((field) => !offered.includes(field));
}
