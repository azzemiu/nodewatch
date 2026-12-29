import type { ApiPropertyOptions } from '@nestjs/swagger';
import {
  ADDRESS_KINDS,
  ASSET_CATEGORIES,
  ASSET_CRITICALITIES,
  ASSET_ENVIRONMENTS,
  ASSET_SORT_PERMISSIONS,
  ASSET_STATUSES,
  ASSET_TYPES,
  SPEC_FIELDS,
  type SpecFieldDefinition,
} from '@nodewatch/domain';

/** The values of the definitions in `packages/domain`, for checking and documenting requests. */
const keys = <Value extends string>(definitions: Readonly<Record<Value, unknown>>) =>
  Object.keys(definitions) as Value[];

export const TYPES = keys(ASSET_TYPES);
export const CATEGORIES = keys(ASSET_CATEGORIES);
export const STATUSES = keys(ASSET_STATUSES);
export const CRITICALITIES = keys(ASSET_CRITICALITIES);
export const ENVIRONMENTS = keys(ASSET_ENVIRONMENTS);
export const KINDS = keys(ADDRESS_KINDS);
export const SORT_FIELDS = keys(ASSET_SORT_PERMISSIONS);

function describeField(definition: SpecFieldDefinition) {
  const { label: description } = definition;
  switch (definition.kind) {
    case 'text':
      return { type: 'string' as const, maxLength: definition.maxLength, description };
    case 'number': {
      const { min: minimum, max: maximum, decimals, unit } = definition;
      return {
        type: decimals === 0 ? ('integer' as const) : ('number' as const),
        ...{ minimum, maximum },
        description: unit ? `${description} in ${unit}` : description,
      };
    }
    case 'choice':
      return { type: 'string' as const, enum: Object.keys(definition.options), description };
    case 'yes-no':
      return { type: 'boolean' as const, description };
  }
}

/** Generated from the definitions, so the documentation cannot differ from the rules. */
export const specsSchema = (description: string, isNullable = false): ApiPropertyOptions => ({
  type: 'object',
  description,
  additionalProperties: false,
  properties: Object.fromEntries(
    Object.entries<SpecFieldDefinition>(SPEC_FIELDS).map(([name, definition]) => [
      name,
      { ...describeField(definition), ...(isNullable && { nullable: true }) },
    ]),
  ),
});
