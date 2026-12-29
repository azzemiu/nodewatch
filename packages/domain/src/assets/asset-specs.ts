import type { AssetSpecs, FieldError } from '@nodewatch/shared';
import { type Checked, checkText } from './texts.js';

interface FieldBase {
  label: string;
}

export type SpecField = keyof AssetSpecs;

export type SpecFieldDefinition = FieldBase &
  (
    | { kind: 'text'; maxLength: number }
    /** `decimals` is the number of digits after the point. `unit` belongs behind the number. */
    | { kind: 'number'; min: number; max: number; decimals: number; unit?: string }
    | { kind: 'choice'; options: Readonly<Record<string, string>> }
    | { kind: 'yes-no' }
  );

type Definitions = {
  [Field in SpecField]-?: Extract<
    SpecFieldDefinition,
    {
      kind: NonNullable<AssetSpecs[Field]> extends boolean
        ? 'yes-no'
        : NonNullable<AssetSpecs[Field]> extends number
          ? 'number'
          : 'text' | 'choice';
    }
  > & {
    // A choice must offer exactly the values of the contract.
    options?: string extends NonNullable<AssetSpecs[Field]>
      ? never
      : Record<Extract<NonNullable<AssetSpecs[Field]>, string>, string>;
  };
};

const text = (label: string, maxLength = 100) => ({ label, kind: 'text', maxLength }) as const;
const whole = (label: string, max: number, unit?: string) =>
  ({ label, kind: 'number', min: 1, max, decimals: 0, ...(unit && { unit }) }) as const;
const gigabytes = (label: string, max: number) =>
  ({ label, kind: 'number', min: 0.001, max, decimals: 3, unit: 'GB' }) as const;

/**
 * Every technical field that is not a column. The API validates with these definitions, and forms
 * are built from them. Never add a field for a password, a key or another secret.
 */
export const SPEC_FIELDS = {
  cpu: text('Processor', 200),
  cpuCores: whole('Processor cores', 4096),
  architecture: {
    label: 'Architecture',
    kind: 'choice',
    options: { X86: 'x86 (32-bit)', X86_64: 'x86-64', ARM64: 'ARM64', OTHER: 'Other' },
  },
  memoryGb: gigabytes('Memory', 65_536),
  storageGb: gigabytes('Storage', 100_000_000),
  operatingSystem: text('Operating system'),
  osVersion: text('Operating system version'),
  firmwareVersion: text('Firmware version'),
  portCount: whole('Network ports', 4096),
  printTechnology: {
    label: 'Print technology',
    kind: 'choice',
    options: { LASER: 'Laser', INKJET: 'Inkjet', THERMAL: 'Thermal', OTHER: 'Other' },
  },
  printsInColor: { label: 'Prints in color', kind: 'yes-no' },
  capacityVa: whole('Capacity', 10_000_000, 'VA'),
  image: text('Image', 300),
  nodeCount: whole('Nodes', 100_000),
  apiStyle: {
    label: 'API style',
    kind: 'choice',
    options: { REST: 'REST', GRAPHQL: 'GraphQL', GRPC: 'gRPC', SOAP: 'SOAP', OTHER: 'Other' },
  },
  software: text('Software'),
  softwareVersion: text('Software version'),
  provider: text('Provider'),
  region: text('Region'),
} as const satisfies Definitions;

const isSpecField = (name: string): name is SpecField => Object.hasOwn(SPEC_FIELDS, name);

type SpecValue = string | number | boolean;

/** Returns a value that can be stored, null for an empty one, or the problem. */
function checkValue(definition: SpecFieldDefinition, input: unknown): Checked<SpecValue | null> {
  if (input === null) return { value: null };
  switch (definition.kind) {
    case 'text':
      if (typeof input !== 'string') return { problem: 'must be a text' };
      return checkText(input, definition);
    case 'number': {
      const { min, max, decimals } = definition;
      if (typeof input !== 'number' || !Number.isFinite(input)) {
        return { problem: 'must be a number' };
      }
      if (input < min || input > max) return { problem: `must be between ${min} and ${max}` };
      if (Number(input.toFixed(decimals)) !== input) {
        return {
          problem:
            decimals === 0
              ? 'must be a whole number'
              : `must have at most ${decimals} digits after the point`,
        };
      }
      return { value: input };
    }
    case 'choice':
      if (typeof input !== 'string' || !Object.hasOwn(definition.options, input)) {
        return { problem: `must be one of: ${Object.keys(definition.options).join(', ')}` };
      }
      return { value: input };
    case 'yes-no':
      return typeof input === 'boolean' ? { value: input } : { problem: 'must be true or false' };
  }
}

export interface CheckedSpecs {
  specs: AssetSpecs;
  /** With names such as `specs.memoryGb`. Nothing may be stored when there are any. */
  errors: FieldError[];
}

/**
 * Checks the complete specifications of an asset. Fields that nobody knows and fields that this type
 * does not have are errors, so nothing is dropped silently. Null and empty texts are left out.
 *
 * @param fields What the type offers, see `specFieldsOf`.
 */
export function checkSpecs(fields: readonly SpecField[], input: unknown): CheckedSpecs {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { specs: {}, errors: [{ field: 'specs', messages: ['must be an object'] }] };
  }
  const specs: Partial<Record<SpecField, SpecValue>> = {};
  const errors: FieldError[] = [];
  for (const [name, entry] of Object.entries(input)) {
    const reject = (problem: string) =>
      errors.push({ field: `specs.${name}`, messages: [problem] });
    if (!isSpecField(name)) {
      reject('is not a known field');
    } else if (!fields.includes(name)) {
      // Emptying a field that the new type does not have must be possible.
      if (entry !== null) reject('is not used for this type');
    } else {
      const { value, problem } = checkValue(SPEC_FIELDS[name], entry);
      if (problem !== undefined) reject(problem);
      else if (value !== null && value !== undefined) specs[name] = value;
    }
  }
  return { specs: specs as AssetSpecs, errors };
}

/** Turns specifications of one version into the next one. Must accept every stored value. */
export type SpecUpgrade = (specs: Record<string, unknown>) => Record<string, unknown>;

/**
 * Steps from version 1 to 2, from 2 to 3 and so on. None has been necessary so far.
 *
 * A new field and a wider limit need no step. Add one when a field gets another name, unit or
 * meaning, or disappears. Never change or remove a step, because old rows may still need it.
 */
const SPEC_UPGRADES: readonly SpecUpgrade[] = [];

/** Store it in `specsVersion` whenever specifications are written. */
export const SPECS_VERSION = SPEC_UPGRADES.length + 1;

export interface StoredSpecs {
  specs: AssetSpecs;
  /** Stored fields that the current definitions do not accept. They are kept until somebody edits. */
  ignored: string[];
}

/**
 * Reads stored specifications of any version. It never fails, because an asset must stay readable
 * after the definitions have become stricter, and also for an older process during an update.
 */
export function readSpecs(
  stored: Record<string, unknown>,
  version: number,
  upgrades: readonly SpecUpgrade[] = SPEC_UPGRADES,
): StoredSpecs {
  const current = upgrades.slice(version - 1).reduce((specs, upgrade) => upgrade(specs), stored);
  const specs: Partial<Record<SpecField, SpecValue>> = {};
  const ignored: string[] = [];
  for (const [name, entry] of Object.entries(current)) {
    const value = isSpecField(name) ? checkValue(SPEC_FIELDS[name], entry).value : undefined;
    if (value === null || value === undefined) ignored.push(name);
    else specs[name as SpecField] = value;
  }
  return { specs: specs as AssetSpecs, ignored };
}
