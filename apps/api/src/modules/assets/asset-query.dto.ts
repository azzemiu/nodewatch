import { ApiPropertyOptional } from '@nestjs/swagger';
import { ASSET_LIMITS } from '@nodewatch/domain';
import type {
  AssetCategory,
  AssetCriticality,
  AssetEnvironment,
  AssetListQuery,
  AssetSortField,
  AssetStatus,
  AssetType,
} from '@nodewatch/shared';
import { Transform, type TransformFnParams, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { applyDecorators } from '@nestjs/common';
import { parseUuid } from '../../common/validation/uuid.js';
import {
  CATEGORIES,
  CRITICALITIES,
  ENVIRONMENTS,
  SORT_FIELDS,
  STATUSES,
  TYPES,
} from './asset-values.js';

const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

/** `?type=SERVER` and `?type=SERVER&type=LAPTOP` both become a list. */
const toList = ({ value }: TransformFnParams): unknown =>
  value === undefined ? undefined : [value].flat();
const toIds = (params: TransformFnParams): unknown => {
  const list = toList(params);
  return Array.isArray(list) ? list.map((id: unknown) => parseUuid(id) ?? id) : list;
};

/** One or several of the values. Several mean "or". */
const OneOrMore = (values: string[], description?: string) =>
  applyDecorators(
    ApiPropertyOptional({
      enum: values,
      isArray: true,
      ...(description !== undefined && { description }),
    }),
    IsOptional(),
    ArrayUnique(),
    ArrayMaxSize(values.length),
    IsIn(values, { each: true }),
    Transform(toList),
  );

class PageQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: PAGE_SIZE })
  @Max(MAX_PAGE_SIZE)
  @Min(1)
  @IsInt()
  @Type(() => Number)
  limit: number = PAGE_SIZE;

  @ApiPropertyOptional({
    description: 'The `nextCursor` of the previous page. Keep all other parameters as they were',
  })
  @MaxLength(2000)
  @IsNotEmpty()
  @IsString()
  @IsOptional()
  cursor?: string;
}

export class AssetActivityQueryDto extends PageQueryDto {}

export class AssetQueryDto extends PageQueryDto implements AssetListQuery {
  @ApiPropertyOptional({
    maxLength: 100,
    example: 'web',
    description:
      'Part of the name, or an inventory number such as `A-142`. With `assets:view-details` also part of the external inventory number, manufacturer, model, serial number or an address',
  })
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.normalize('NFC').trim() : value,
  )
  @Matches(/^[^\p{Cc}\p{Cs}]*$/u, { message: 'search must not contain control characters' })
  @MaxLength(100)
  @IsString()
  @IsOptional()
  search?: string;

  @OneOrMore(CATEGORIES, 'Follows from the type')
  category?: AssetCategory[];

  @OneOrMore(TYPES)
  type?: AssetType[];

  @OneOrMore(STATUSES)
  status?: AssetStatus[];

  @OneOrMore(CRITICALITIES)
  criticality?: AssetCriticality[];

  @OneOrMore(ENVIRONMENTS)
  environment?: AssetEnvironment[];

  @ApiPropertyOptional({ description: 'The ID of a member, or `NOBODY`' })
  @Transform(({ value }: TransformFnParams): unknown => parseUuid(value) ?? value)
  @Matches(/^(NOBODY|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/, {
    message: 'responsible must be a UUID or NOBODY',
  })
  @IsString()
  @IsOptional()
  responsible?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Includes the locations below it. Needs `assets:view-details`',
  })
  @Transform(({ value }: TransformFnParams): unknown => parseUuid(value) ?? value)
  @IsUUID()
  @IsOptional()
  location?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Assets that have all of these tags. Needs `assets:view-details`',
  })
  @Transform(toIds)
  @ArrayUnique()
  @ArrayMaxSize(ASSET_LIMITS.tags)
  @IsUUID(undefined, { each: true })
  @IsOptional()
  tag?: string[];

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: 'Shows archived assets instead of the others',
  })
  @Transform(({ value }: TransformFnParams): unknown =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  @IsOptional()
  archived?: boolean;

  @ApiPropertyOptional({ enum: SORT_FIELDS, default: 'name' })
  @IsIn(SORT_FIELDS)
  @IsOptional()
  sort?: AssetSortField;

  @ApiPropertyOptional({
    enum: ['asc', 'desc'],
    description:
      '`desc` for `updatedAt`, which begins with the latest change, otherwise `asc`. `criticality` with `asc` begins with `CRITICAL`',
  })
  @IsIn(['asc', 'desc'])
  @IsOptional()
  direction?: 'asc' | 'desc';
}
