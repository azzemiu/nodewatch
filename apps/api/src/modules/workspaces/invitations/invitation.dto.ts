import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  AnswerInvitationRequest,
  CreateInvitationRequest,
  InvitableRole,
  InvitationDelivery,
  InvitationListResponse,
  InvitationPreviewRequest,
  InvitationPreviewResponse,
  InvitationResponse,
  InvitationStatus,
  ReceivedInvitationResponse,
  WorkspaceRole,
} from '@nodewatch/shared';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { TokenField } from '../../auth/dto/account-recovery.dto.js';
import { EmailField } from '../../auth/dto/account.dto.js';

const INVITABLE_ROLES = ['ADMIN', 'MEMBER', 'VIEWER'] as const satisfies InvitableRole[];
const STATUSES = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'REVOKED',
  'EXPIRED',
] as const satisfies InvitationStatus[];
const DELIVERIES = [
  'PENDING',
  'SENDING',
  'SENT',
  'FAILED',
  'UNKNOWN',
] as const satisfies InvitationDelivery[];
const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

export class CreateInvitationDto implements CreateInvitationRequest {
  @EmailField()
  email!: string;

  @ApiProperty({ enum: INVITABLE_ROLES, description: 'An owner is appointed only by a transfer' })
  @IsIn(INVITABLE_ROLES)
  role!: InvitableRole;
}

export class InvitationQueryDto {
  @ApiPropertyOptional({ enum: STATUSES, description: 'All by default' })
  @IsIn(STATUSES)
  @IsOptional()
  status?: InvitationStatus;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: PAGE_SIZE })
  @Max(MAX_PAGE_SIZE)
  @Min(1)
  @IsInt()
  @Type(() => Number)
  limit: number = PAGE_SIZE;

  @ApiPropertyOptional({ description: 'The `nextCursor` of the previous page' })
  @MaxLength(200)
  @IsNotEmpty()
  @IsString()
  @IsOptional()
  cursor?: string;
}

export class InvitationTokenDto implements InvitationPreviewRequest {
  @TokenField()
  token!: string;
}

export class AnswerInvitationDto implements AnswerInvitationRequest {
  @ApiPropertyOptional()
  // Not IsOptional, which would treat null as if the link had not been used.
  @ValidateIf((_, value) => value !== undefined)
  @TokenField()
  token?: string;
}

class InviterDto {
  @ApiProperty({ example: 'Alex' })
  firstName!: string;

  @ApiProperty({ example: 'Morgan' })
  lastName!: string;
}

class InvitingMemberDto extends InviterDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;
}

export class InvitationDto implements InvitationResponse<Date> {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'sam@example.com' })
  email!: string;

  @ApiProperty({ enum: INVITABLE_ROLES })
  role!: WorkspaceRole;

  @ApiProperty({ enum: STATUSES })
  status!: InvitationStatus;

  @ApiProperty({
    enum: DELIVERIES,
    description:
      'About the latest email. PENDING: the API still tries. SENT: the mail server has accepted it, which does not prove that it arrived. FAILED: not sent. UNKNOWN: interrupted, so it may have arrived',
  })
  delivery!: InvitationDelivery;

  @ApiProperty({ type: InvitingMemberDto, description: 'Who sent the latest email' })
  invitedBy!: InvitingMemberDto;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  lastSentAt!: Date;

  @ApiProperty({ description: 'The invitation cannot be sent again before this time' })
  resendAvailableAt!: Date;

  @ApiProperty()
  expiresAt!: Date;
}

export class InvitationListDto implements InvitationListResponse<Date> {
  @ApiProperty({ type: [InvitationDto] })
  items!: InvitationDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Null on the last page' })
  nextCursor!: string | null;
}

class InvitationOfferDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Engineering' })
  workspaceName!: string;

  @ApiProperty({ enum: INVITABLE_ROLES })
  role!: WorkspaceRole;

  @ApiProperty({ type: InviterDto })
  invitedBy!: InviterDto;

  @ApiProperty()
  expiresAt!: Date;
}

export class ReceivedInvitationDto
  extends InvitationOfferDto
  implements ReceivedInvitationResponse<Date>
{
  @ApiProperty({
    description:
      'Whether accepting without the link needs `POST /auth/confirm-email` first. Only for the role ADMIN',
  })
  confirmationRequired!: boolean;
}

export class InvitationPreviewDto
  extends InvitationOfferDto
  implements InvitationPreviewResponse<Date>
{
  @ApiProperty({ example: 'sam@example.com', description: 'Only this address can accept' })
  email!: string;
}
