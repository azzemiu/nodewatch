import { HttpStatus } from '@nestjs/common';
import type { AssetErrorCode } from '@nodewatch/shared';
import { ApiException, type FieldError } from '../../common/errors/api-exception.js';

const assetError = (
  status: HttpStatus,
  code: AssetErrorCode,
  message: string,
  errors?: FieldError[],
) => new ApiException(status, code, message, errors);

export function invalidData(errors: FieldError[]): ApiException {
  return new ApiException(
    HttpStatus.BAD_REQUEST,
    'VALIDATION_ERROR',
    'Invalid request data',
    errors,
  );
}

/** The same answer for unknown assets and for those of other workspaces. */
export const assetNotFound = () =>
  assetError(HttpStatus.NOT_FOUND, 'ASSET_NOT_FOUND', 'This asset does not exist');

export const assetChanged = () =>
  assetError(
    HttpStatus.CONFLICT,
    'ASSET_CHANGED',
    'This asset was changed in the meantime. Load it again and compare',
  );

export const assetArchived = () =>
  assetError(
    HttpStatus.CONFLICT,
    'ASSET_ARCHIVED',
    'This asset is archived. Restore it before you change it',
  );

export const assetIdTaken = () =>
  assetError(
    HttpStatus.CONFLICT,
    'ASSET_ID_TAKEN',
    'An asset with this ID exists already, and it differs from this request',
  );

export const assetLimitReached = (limit: number) =>
  assetError(
    HttpStatus.CONFLICT,
    'ASSET_LIMIT_REACHED',
    `A workspace can have ${limit} assets, including archived ones`,
  );

/** Only for changes. Everybody who may change assets also sees external numbers. */
export const externalNumberTaken = () =>
  assetError(
    HttpStatus.CONFLICT,
    'EXTERNAL_INVENTORY_NUMBER_TAKEN',
    'Another asset has this external inventory number. It may be archived',
    [{ field: 'externalInventoryNumber', messages: ['is used by another asset'] }],
  );

/** Names the fields, so that a form can ask before it empties them. */
export const fieldsNotSupported = (fields: string[]) =>
  assetError(
    HttpStatus.CONFLICT,
    'FIELDS_NOT_SUPPORTED',
    'The new type does not have fields that contain a value. Empty them with null to continue',
    fields.map((field) => ({ field, messages: ['is not used for this type'] })),
  );

export const memberCannotReceiveWork = () =>
  assetError(
    HttpStatus.CONFLICT,
    'MEMBER_CANNOT_RECEIVE_WORK',
    'A viewer cannot be responsible for an asset',
  );

export const locationNotFound = () =>
  assetError(HttpStatus.NOT_FOUND, 'LOCATION_NOT_FOUND', 'This location does not exist');

export const tagNotFound = () =>
  assetError(HttpStatus.NOT_FOUND, 'TAG_NOT_FOUND', 'One of the tags does not exist');

export function filtersNotAllowed(filters: string[]): ApiException {
  return new ApiException(
    HttpStatus.FORBIDDEN,
    'PERMISSION_DENIED',
    'Your role in this workspace does not allow these filters',
    filters.map((field) => ({ field, messages: ['needs the permission assets:view-details'] })),
  );
}
