import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  ChangeMemberRoleRequest,
  MemberListResponse,
  MemberResponse,
  MemberRoleChangeResponse,
  TransferOwnershipRequest,
  UnassignedWork,
  WorkspaceRole,
} from '@nodewatch/shared';
import { Transform, Type, type TransformFnParams } from 'class-transformer';
import {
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
import { parseUuid } from '../../../common/validation/uuid.js';
import { DeleteWorkspaceDto } from '../workspace.dto.js';

const ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const satisfies WorkspaceRole[];
const ASSIGNABLE_ROLES = ['ADMIN', 'MEMBER', 'VIEWER'] as const satisfies WorkspaceRole[];
const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

export class MemberQueryDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Part of the name. Users who can see email addresses also find members by a part of theirs',
  })
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Matches(/^\P{Cc}*$/u, { message: 'search must not contain control characters' })
  @MaxLength(100)
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ enum: ROLES })
  @IsIn(ROLES)
  @IsOptional()
  role?: WorkspaceRole;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: PAGE_SIZE })
  @Max(MAX_PAGE_SIZE)
  @Min(1)
  @IsInt()
  @Type(() => Number)
  limit: number = PAGE_SIZE;

  @ApiPropertyOptional({ description: 'The `nextCursor` of the previous page' })
  @MaxLength(2000)
  @IsNotEmpty()
  @IsString()
  @IsOptional()
  cursor?: string;
}

export class ChangeMemberRoleDto implements ChangeMemberRoleRequest {
  @ApiProperty({ enum: ASSIGNABLE_ROLES, description: 'An owner is appointed only by a transfer' })
  @IsIn(ASSIGNABLE_ROLES)
  role!: ChangeMemberRoleRequest['role'];
}

export class TransferOwnershipDto extends DeleteWorkspaceDto implements TransferOwnershipRequest {
  @ApiProperty({ format: 'uuid', description: 'The member who becomes the owner' })
  // The service compares it with the ID of the owner.
  @Transform(({ value }: TransformFnParams): unknown => parseUuid(value) ?? value)
  @IsUUID()
  userId!: string;
}

export class MemberDto implements MemberResponse<Date> {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Alex' })
  firstName!: string;

  @ApiProperty({ example: 'Morgan' })
  lastName!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'alex@example.com',
    description: 'Null unless it is the own address, or the user is an owner or admin',
  })
  email!: string | null;

  @ApiProperty({ enum: ROLES })
  role!: WorkspaceRole;

  @ApiProperty()
  joinedAt!: Date;
}

export class MemberListDto implements MemberListResponse<Date> {
  @ApiProperty({ type: [MemberDto] })
  items!: MemberDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Null on the last page' })
  nextCursor!: string | null;
}

export class UnassignedWorkDto implements UnassignedWork {
  @ApiProperty({ description: 'Tasks that lost their assignee, without finished ones' })
  unassignedTasks!: number;

  @ApiProperty()
  assetsWithoutOwner!: number;
}

export class MemberRoleChangeDto extends MemberDto implements MemberRoleChangeResponse<Date> {
  @ApiProperty({ description: 'Tasks that lost their assignee, without finished ones' })
  unassignedTasks!: number;

  @ApiProperty()
  assetsWithoutOwner!: number;
}
