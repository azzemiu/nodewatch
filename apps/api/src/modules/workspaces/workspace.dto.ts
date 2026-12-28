import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import type {
  CreateWorkspaceRequest,
  DeletedWorkspaceResponse,
  DeleteWorkspaceRequest,
  RestoreWorkspaceRequest,
  UpdateWorkspaceRequest,
  WorkspacePermission,
  WorkspaceResponse,
  WorkspaceRole,
} from '@nodewatch/shared';
import { Transform, type TransformFnParams } from 'class-transformer';
import { IsString, Matches } from 'class-validator';
import { ExistingPasswordField } from '../auth/dto/account.dto.js';

const NAME_MAX_LENGTH = 60;

/** Equal names must be stored the same way, whatever keyboard or system they come from. */
function normalizeName({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.normalize('NFC').trim() : value;
}

function WorkspaceNameField() {
  return applyDecorators(
    ApiProperty({
      example: 'Engineering',
      minLength: 1,
      maxLength: NAME_MAX_LENGTH,
      description: 'Spaces at the ends are removed. Names do not have to be unique',
    }),
    Transform(normalizeName),
    // Not MaxLength, which counts some emoji differently than the database.
    Matches(new RegExp(`^.{0,${NAME_MAX_LENGTH}}$`, 'su'), {
      message: `name must be shorter than or equal to ${NAME_MAX_LENGTH} characters`,
    }),
    // Line breaks and marks that change the direction of text could disguise a name in an email.
    // PostgreSQL cannot store halves of surrogate pairs (Cs) in the event.
    Matches(/^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]*$/u, {
      message: 'name must not contain control characters',
    }),
    Matches(/[\p{L}\p{N}\p{P}\p{S}]/u, { message: 'name should not be empty' }),
    IsString(),
  );
}

export class CreateWorkspaceDto implements CreateWorkspaceRequest {
  @WorkspaceNameField()
  name!: string;
}

export class UpdateWorkspaceDto implements UpdateWorkspaceRequest {
  @WorkspaceNameField()
  name!: string;
}

/** For changes that are hard to undo. */
export class DeleteWorkspaceDto implements DeleteWorkspaceRequest {
  @ApiProperty({ example: 'Engineering', description: 'The name of the workspace, to confirm' })
  @Transform(normalizeName)
  @IsString()
  workspaceName!: string;

  @ExistingPasswordField()
  currentPassword!: string;
}

export class RestoreWorkspaceDto implements RestoreWorkspaceRequest {
  @ExistingPasswordField()
  currentPassword!: string;
}

export class DeletedWorkspaceDto implements DeletedWorkspaceResponse<Date> {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Engineering' })
  name!: string;

  @ApiProperty()
  deletedAt!: Date;

  @ApiProperty({ description: 'From this moment on, the workspace can no longer be restored' })
  restorableUntil!: Date;
}

export class WorkspaceDto implements WorkspaceResponse<Date> {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Engineering' })
  name!: string;

  @ApiProperty({
    enum: ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'],
    description: 'The role of the current user',
  })
  role!: WorkspaceRole;

  @ApiProperty({
    type: [String],
    example: ['workspace:view', 'tasks:write'],
    description: 'What the role allows. For showing or hiding controls only',
  })
  permissions!: WorkspacePermission[];

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ description: 'The latest change of the workspace itself, not of its members' })
  updatedAt!: Date;
}
