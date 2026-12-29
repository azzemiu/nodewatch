import { ApiProperty } from '@nestjs/swagger';
import type {
  AddressKind,
  AssetActivityChange,
  AssetActivityItem,
  AssetActivityResponse,
  AssetAddress,
  AssetCriticality,
  AssetDetails,
  AssetEnvironment,
  AssetListDetails,
  AssetListItem,
  AssetListResponse,
  AssetOverview,
  AssetPerson,
  AssetResponse,
  AssetSpecs,
  AssetStatus,
  AssetType,
  LocationReference,
  PastPerson,
  TagReference,
} from '@nodewatch/shared';
import {
  CRITICALITIES,
  ENVIRONMENTS,
  KINDS,
  specsSchema,
  STATUSES,
  TYPES,
} from './asset-values.js';

/*
 * Documents the answers. The functions in `asset-rows.ts` and `AssetActivityService` build them field
 * by field, because these classes do not remove anything.
 */

const DETAILS = 'Null without the permission `assets:view-details`, so always for viewers';

class AssetPersonDto implements AssetPerson {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Alex' })
  firstName!: string;

  @ApiProperty({ example: 'Morgan' })
  lastName!: string;
}

/** An object whose properties are always present. */
const object = (properties: Record<string, object>) => ({
  type: 'object',
  required: Object.keys(properties),
  properties,
});
const uuid = { type: 'string', format: 'uuid' };
const pastPerson = {
  description: 'People who have left the workspace are not named',
  oneOf: [
    object({
      isMember: { type: 'boolean', enum: [true] },
      userId: uuid,
      firstName: { type: 'string', example: 'Alex' },
      lastName: { type: 'string', example: 'Morgan' },
    }),
    object({ isMember: { type: 'boolean', enum: [false] } }),
  ],
};

class ReferenceDto implements LocationReference, TagReference {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Server room' })
  name!: string;
}

class AssetAddressDto implements AssetAddress {
  @ApiProperty({ enum: KINDS })
  kind!: AddressKind;

  @ApiProperty({ example: '192.0.2.10' })
  value!: string;

  @ApiProperty({ type: 'integer', nullable: true })
  port!: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'Management' })
  label!: string | null;
}

export class AssetOverviewDto implements AssetOverview<Date> {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'integer', example: 142, description: 'Shown as `A-142`. Never changes' })
  inventoryNumber!: number;

  @ApiProperty({ example: 'Web server 1' })
  name!: string;

  @ApiProperty({ enum: TYPES })
  type!: AssetType;

  @ApiProperty({ enum: STATUSES })
  status!: AssetStatus;

  @ApiProperty()
  statusChangedAt!: Date;

  @ApiProperty({ enum: CRITICALITIES })
  criticality!: AssetCriticality;

  @ApiProperty({ enum: ENVIRONMENTS, nullable: true })
  environment!: AssetEnvironment | null;

  @ApiProperty({ type: AssetPersonDto, nullable: true })
  responsible!: AssetPersonDto | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  @ApiProperty({ type: Date, nullable: true, description: 'Null while the asset is not archived' })
  archivedAt!: Date | null;

  @ApiProperty({ type: 'integer', example: 1, description: 'Send it with the next change' })
  version!: number;
}

class AssetListDetailsDto implements AssetListDetails {
  @ApiProperty({ type: String, nullable: true, example: 'INV-000123' })
  externalInventoryNumber!: string | null;

  @ApiProperty({ type: ReferenceDto, nullable: true })
  location!: ReferenceDto | null;

  @ApiProperty({ type: [ReferenceDto] })
  tags!: ReferenceDto[];

  @ApiProperty({ type: AssetAddressDto, nullable: true })
  primaryAddress!: AssetAddressDto | null;
}

class AssetDetailsDto implements AssetDetails {
  @ApiProperty({ type: String, nullable: true, example: 'INV-000123' })
  externalInventoryNumber!: string | null;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: ReferenceDto, nullable: true })
  location!: ReferenceDto | null;

  @ApiProperty({ type: [ReferenceDto], description: 'By name' })
  tags!: ReferenceDto[];

  @ApiProperty({ type: String, nullable: true })
  manufacturer!: string | null;

  @ApiProperty({ type: String, nullable: true })
  model!: string | null;

  @ApiProperty({ type: String, nullable: true })
  serialNumber!: string | null;

  @ApiProperty(specsSchema('Only the fields that have a value'))
  specs!: AssetSpecs;

  @ApiProperty({ type: [AssetAddressDto], description: 'The first one is the primary address' })
  addresses!: AssetAddressDto[];

  @ApiProperty({ ...pastPerson, nullable: true })
  createdBy!: PastPerson | null;
}

export class AssetDto implements AssetResponse<Date> {
  @ApiProperty({ type: AssetOverviewDto })
  asset!: AssetOverviewDto;

  @ApiProperty({ type: AssetDetailsDto, nullable: true, description: DETAILS })
  details!: AssetDetailsDto | null;
}

export class AssetListItemDto implements AssetListItem<Date> {
  @ApiProperty({ type: AssetOverviewDto })
  asset!: AssetOverviewDto;

  @ApiProperty({ type: AssetListDetailsDto, nullable: true, description: DETAILS })
  details!: AssetListDetailsDto | null;
}

export class AssetListDto implements AssetListResponse<Date> {
  @ApiProperty({ type: [AssetListItemDto] })
  items!: AssetListItemDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Null on the last page' })
  nextCursor!: string | null;
}

const change = (types: string[], properties: Record<string, object> = {}) =>
  object({ type: { type: 'string', enum: types }, ...properties });
const personOrNobody = { ...pastPerson, nullable: true };
const place = { ...object({ id: uuid, name: { type: 'string' } }), nullable: true };

class AssetActivityItemDto implements AssetActivityItem<Date> {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty(pastPerson)
  actor!: PastPerson;

  @ApiProperty()
  occurredAt!: Date;

  @ApiProperty({
    description:
      'What happened. Entered texts are never part of it. Viewers do not get changes of the location, and see only that other technical fields have changed',
    oneOf: [
      change(['ASSET_CREATED'], { assetType: { type: 'string', enum: TYPES } }),
      change(['ASSET_UPDATED'], {
        fields: { type: 'array', items: { type: 'string' }, example: ['name'] },
        hasHiddenFields: { type: 'boolean' },
      }),
      change(['ASSET_RESPONSIBLE_CHANGED'], {
        previous: personOrNobody,
        responsible: personOrNobody,
        reason: {
          type: 'string',
          enum: ['REQUESTED', 'MEMBER_REMOVED', 'MEMBER_LEFT', 'MEMBER_BECAME_VIEWER'],
        },
      }),
      change(['ASSET_STATUS_CHANGED'], {
        previous: { type: 'string', enum: STATUSES },
        status: { type: 'string', enum: STATUSES },
      }),
      change(['ASSET_CRITICALITY_CHANGED'], {
        previous: { type: 'string', enum: CRITICALITIES },
        criticality: { type: 'string', enum: CRITICALITIES },
      }),
      change(['ASSET_LOCATION_CHANGED'], { previous: place, location: place }),
      change(['ASSET_ARCHIVED', 'ASSET_RESTORED']),
    ],
  })
  change!: AssetActivityChange;
}

export class AssetActivityDto implements AssetActivityResponse<Date> {
  @ApiProperty({ type: [AssetActivityItemDto], description: 'The newest first' })
  items!: AssetActivityItemDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Null on the last page' })
  nextCursor!: string | null;
}
