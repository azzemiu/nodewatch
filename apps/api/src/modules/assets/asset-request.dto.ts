import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ASSET_DEFAULTS, ASSET_LIMITS } from '@nodewatch/domain';
import type {
  AddressKind,
  AssetAddress,
  AssetCriticality,
  AssetEnvironment,
  AssetStatus,
  AssetType,
  ChangeAssetArchiveRequest,
  CreateAssetRequest,
  UpdateAssetRequest,
} from '@nodewatch/shared';
import { Transform, type TransformFnParams, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { parseUuid } from '../../common/validation/uuid.js';
import {
  CRITICALITIES,
  ENVIRONMENTS,
  KINDS,
  specsSchema,
  STATUSES,
  TYPES,
} from './asset-values.js';

/*
 * These classes check the shape of a request. What a text, an address or a specification may contain
 * is decided by `packages/domain`, see `applyInput`.
 */

/** May be left out. `IsOptional` would also accept null, which means "empty this field". */
const MayBeMissing = () => ValidateIf((_, value) => value !== undefined);

const lowerCaseId = ({ value }: TransformFnParams): unknown => parseUuid(value) ?? value;

export class AssetAddressInputDto implements AssetAddress {
  @ApiProperty({ enum: KINDS })
  @IsIn(KINDS)
  kind!: AddressKind;

  @ApiProperty({
    example: '192.0.2.10',
    description:
      'Stored in one form, for example `08:00:2b:01:02:03`. A URL must not contain a password. Nothing connects to it',
  })
  @IsString()
  value!: string;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 1,
    maximum: 65_535,
    description: 'Only for host names and IP addresses',
  })
  @IsInt()
  @IsOptional()
  @Transform(({ value }: TransformFnParams): unknown => value ?? null)
  port: number | null = null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: ASSET_LIMITS.addressLabel,
    example: 'Management',
  })
  @IsString()
  @IsOptional()
  @Transform(({ value }: TransformFnParams): unknown => value ?? null)
  label: string | null = null;
}

/** Everything that a person can enter, apart from the name, the type and the specifications. */
class AssetInputDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: ASSET_LIMITS.identification,
    example: 'INV-000123',
    description:
      'The number that the organization uses itself. A text, so leading zeros stay. Unique in the workspace, without regard to case',
  })
  @IsString()
  @IsOptional()
  externalInventoryNumber?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: ASSET_LIMITS.description })
  @IsString()
  @IsOptional()
  description?: string | null;

  @ApiPropertyOptional({
    enum: STATUSES,
    description: `Whether it is in use. A new asset is ${ASSET_DEFAULTS.status} by default`,
  })
  @IsIn(STATUSES)
  @MayBeMissing()
  status?: AssetStatus;

  @ApiPropertyOptional({
    enum: CRITICALITIES,
    description: `How bad a failure is. A new asset has ${ASSET_DEFAULTS.criticality} by default`,
  })
  @IsIn(CRITICALITIES)
  @MayBeMissing()
  criticality?: AssetCriticality;

  @ApiPropertyOptional({ enum: ENVIRONMENTS, nullable: true })
  @IsIn(ENVIRONMENTS)
  @IsOptional()
  environment?: AssetEnvironment | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'An owner, admin or member of the workspace. Null for nobody',
  })
  @Transform(lowerCaseId)
  @IsUUID()
  @IsOptional()
  responsibleId?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'An existing location. Endpoints that manage locations follow later',
  })
  @Transform(lowerCaseId)
  @IsUUID()
  @IsOptional()
  locationId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: ASSET_LIMITS.identification,
    description: 'Only for hardware',
  })
  @IsString()
  @IsOptional()
  manufacturer?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: ASSET_LIMITS.identification,
    description: 'Only for hardware',
  })
  @IsString()
  @IsOptional()
  model?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: ASSET_LIMITS.identification,
    description: 'Only for hardware',
  })
  @IsString()
  @IsOptional()
  serialNumber?: string | null;

  @ApiPropertyOptional({
    type: [AssetAddressInputDto],
    maxItems: ASSET_LIMITS.addresses,
    description: 'The complete list in its order. The first one is the primary address',
  })
  @ValidateNested({ each: true })
  // `ValidateNested` also accepts a list inside of the list.
  @IsObject({ each: true })
  @Type(() => AssetAddressInputDto)
  @ArrayMaxSize(ASSET_LIMITS.addresses)
  @IsArray()
  @MayBeMissing()
  addresses?: AssetAddressInputDto[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: ASSET_LIMITS.tags,
    description:
      'The complete list of existing tags. Endpoints that manage tags follow later. Their order has no meaning',
  })
  @Transform(({ value }: TransformFnParams): unknown =>
    Array.isArray(value) ? value.map((id: unknown) => parseUuid(id) ?? id) : value,
  )
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  @ArrayMaxSize(ASSET_LIMITS.tags)
  @IsArray()
  @MayBeMissing()
  tagIds?: string[];
}

export class CreateAssetDto extends AssetInputDto implements CreateAssetRequest {
  @ApiProperty({
    format: 'uuid',
    description:
      'Chosen by the client. Keep it for every attempt: a repeated request returns the existing asset',
  })
  @Transform(lowerCaseId)
  @IsUUID()
  id!: string;

  @ApiProperty({ maxLength: ASSET_LIMITS.name, example: 'Web server 1' })
  @IsString()
  name!: string;

  @ApiProperty({ enum: TYPES })
  @IsIn(TYPES)
  type!: AssetType;

  @ApiPropertyOptional(
    specsSchema('Each type has only some of these fields. The others are refused'),
  )
  @IsObject()
  @MayBeMissing()
  specs?: NonNullable<CreateAssetRequest['specs']>;
}

export class ChangeAssetArchiveDto implements ChangeAssetArchiveRequest {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    example: 1,
    description: 'The `version` of the asset that the person has seen',
  })
  @Max(2_147_483_647)
  @Min(1)
  @IsInt()
  version!: number;
}

export class UpdateAssetDto extends AssetInputDto implements UpdateAssetRequest {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    example: 1,
    description:
      'The `version` that the form was opened with. An older one than the current is refused',
  })
  @Max(2_147_483_647)
  @Min(1)
  @IsInt()
  version!: number;

  @ApiPropertyOptional({ maxLength: ASSET_LIMITS.name })
  @IsString()
  @MayBeMissing()
  name?: string;

  @ApiPropertyOptional({
    enum: TYPES,
    description: 'Refused while fields have a value that the new type does not have',
  })
  @IsIn(TYPES)
  @MayBeMissing()
  type?: AssetType;

  @ApiPropertyOptional(
    specsSchema('Only the fields that change. Null empties a field. The others stay', true),
  )
  @IsObject()
  @MayBeMissing()
  specs?: NonNullable<UpdateAssetRequest['specs']>;
}
