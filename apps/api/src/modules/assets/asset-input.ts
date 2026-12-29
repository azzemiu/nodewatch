import {
  ASSET_DEFAULTS,
  ASSET_LIMITS,
  type AssetState,
  type Checked,
  checkAddresses,
  checkExternalInventoryNumber,
  checkName,
  checkSpecs,
  checkText,
  DEVICE_FIELDS,
  type DeviceField,
  specFieldsOf,
  type TechnicalField,
  technicalFieldsOf,
  type TextRules,
  unsupportedFields,
} from '@nodewatch/domain';
import type { AssetType, FieldError, UpdateAssetRequest } from '@nodewatch/shared';

/** What a person wants to change. What is left out stays as it is. */
export type AssetInput = Omit<UpdateAssetRequest, 'version' | 'specs'> & { specs?: unknown };

export interface CheckedInput {
  /** The complete asset after the change. */
  state: AssetState;
  /** Belongs to a new `externalInventoryNumber`. Undefined when the request does not contain one. */
  externalInventoryKey: string | null | undefined;
  /** What is wrong with the request. Nothing may be stored when there are any. */
  errors: FieldError[];
  /** Existing values that the new type does not have, and that the request does not empty. */
  unsupported: string[];
}

export const newAsset = (type: AssetType): AssetState => ({
  ...ASSET_DEFAULTS,
  name: '',
  type,
  externalInventoryNumber: null,
  description: null,
  manufacturer: null,
  model: null,
  serialNumber: null,
  specs: {},
  addresses: [],
  tagIds: [],
  responsibleId: null,
  locationId: null,
});

const isDeviceField = (field: string): field is DeviceField => Object.hasOwn(DEVICE_FIELDS, field);
const TEXT: TextRules = { maxLength: ASSET_LIMITS.identification };

/**
 * Applies a request to an asset and checks the result with the rules of `packages/domain`. It reads
 * nothing, so whether people, locations and tags exist is a question for the caller.
 */
export function applyInput(current: AssetState, input: AssetInput): CheckedInput {
  const errors: FieldError[] = [];
  const read = <Value>(field: string, { value, problem }: Checked<Value>, before: Value): Value => {
    if (problem === undefined) return value;
    errors.push({ field, messages: [problem] });
    return before;
  };
  /** Keeps what is left out. Null and an empty text both mean "none". */
  const text = (field: 'description' | DeviceField, rules: TextRules) =>
    input[field] === undefined
      ? current[field]
      : read(field, checkText(input[field] ?? '', rules), current[field]);

  const type = input.type ?? current.type;
  const offered = technicalFieldsOf(type);
  const device = (field: DeviceField) => {
    const value = text(field, TEXT);
    if (input[field] !== undefined && value !== null && !offered.includes(field)) {
      errors.push({ field, messages: ['is not used for this type'] });
    }
    return value;
  };

  const external =
    input.externalInventoryNumber === undefined
      ? undefined
      : read(
          'externalInventoryNumber',
          checkExternalInventoryNumber(input.externalInventoryNumber ?? ''),
          null,
        );
  const addresses = input.addresses && checkAddresses(input.addresses);
  errors.push(...(addresses?.errors ?? []));

  // The request names only the fields that change, and null empties one.
  const change =
    input.specs === undefined ? undefined : checkSpecs(specFieldsOf(type), input.specs);
  errors.push(...(change?.errors ?? []));
  const kept = Object.entries(current.specs).filter(
    ([field]) => !Object.hasOwn(input.specs ?? {}, field),
  );

  const state: AssetState = {
    name:
      input.name === undefined
        ? current.name
        : read('name', checkName(input.name, ASSET_LIMITS.name), current.name),
    type,
    status: input.status ?? current.status,
    criticality: input.criticality ?? current.criticality,
    environment: input.environment === undefined ? current.environment : input.environment,
    externalInventoryNumber:
      external === undefined ? current.externalInventoryNumber : (external?.number ?? null),
    description: text('description', { maxLength: ASSET_LIMITS.description, hasLines: true }),
    manufacturer: device('manufacturer'),
    model: device('model'),
    serialNumber: device('serialNumber'),
    specs: { ...Object.fromEntries(kept), ...change?.specs },
    addresses: addresses?.addresses ?? current.addresses,
    tagIds: input.tagIds ?? current.tagIds,
    responsibleId: input.responsibleId === undefined ? current.responsibleId : input.responsibleId,
    locationId: input.locationId === undefined ? current.locationId : input.locationId,
  };

  const filled = [
    ...(Object.keys(DEVICE_FIELDS) as DeviceField[]).filter((field) => state[field] !== null),
    ...(Object.keys(state.specs) as TechnicalField[]),
  ];
  return {
    state,
    externalInventoryKey: external === undefined ? undefined : (external?.key ?? null),
    errors,
    unsupported:
      type === current.type
        ? []
        : unsupportedFields(type, filled).map((field) =>
            isDeviceField(field) ? field : `specs.${field}`,
          ),
  };
}
