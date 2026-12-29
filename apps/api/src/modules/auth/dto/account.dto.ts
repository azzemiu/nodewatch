import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import type {
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
  UserProfile,
  UserSummary,
} from '@nodewatch/shared';
import { Transform, type TransformFnParams } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { normalizeEmail } from '../../users/email.js';

const PASSWORD_MIN_LENGTH = 15;
const PASSWORD_MAX_LENGTH = 128;
const PASSWORD_EXAMPLE = 'A sufficiently long example passphrase';

/** Changes text only, so that other types still fail validation. */
function TransformText(change: (text: string) => string) {
  return Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? change(value) : value,
  );
}

export function EmailField() {
  return applyDecorators(
    ApiProperty({ example: 'alex@example.com', maxLength: 254 }),
    TransformText(normalizeEmail),
    // Other characters have no single lowercase form, which would make uniqueness ambiguous.
    Matches(/^[\x21-\x7e]*$/, { message: 'email must contain only ASCII characters' }),
    MaxLength(254),
    IsEmail(),
  );
}

function NameField(example: string) {
  return applyDecorators(
    ApiProperty({ example, minLength: 1, maxLength: 100 }),
    TransformText((text) => text.trim()),
    Matches(/^\P{Cc}*$/u, { message: '$property must not contain control characters' }),
    MaxLength(100),
    IsNotEmpty(),
    IsString(),
  );
}

/** Used exactly as sent. Every character is allowed, including spaces at the ends. */
export function NewPasswordField(example: string) {
  return applyDecorators(
    ApiProperty({ example, minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH }),
    MaxLength(PASSWORD_MAX_LENGTH),
    MinLength(PASSWORD_MIN_LENGTH),
    IsString(),
  );
}

/** Accepts passwords that a future policy would no longer allow. */
export function ExistingPasswordField() {
  return applyDecorators(
    ApiProperty({ example: PASSWORD_EXAMPLE, maxLength: PASSWORD_MAX_LENGTH }),
    MaxLength(PASSWORD_MAX_LENGTH),
    IsNotEmpty(),
    IsString(),
  );
}

/** Never add other fields of the account here, such as the address, which needs a new proof. */
export class UpdateProfileDto implements UpdateProfileRequest {
  @NameField('Alex')
  firstName!: string;

  @NameField('Morgan')
  lastName!: string;
}

export class RegisterDto extends UpdateProfileDto implements RegisterRequest {
  @EmailField()
  email!: string;

  @NewPasswordField(PASSWORD_EXAMPLE)
  password!: string;
}

export class LoginDto implements LoginRequest {
  @EmailField()
  email!: string;

  @ExistingPasswordField()
  password!: string;
}

export class UserSummaryDto implements UserSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'alex@example.com' })
  email!: string;

  @ApiProperty({ example: 'Alex' })
  firstName!: string;

  @ApiProperty({ example: 'Morgan' })
  lastName!: string;
}

export class UserProfileDto extends UserSummaryDto implements UserProfile<Date> {
  @ApiProperty({ type: String, format: 'date-time', nullable: true, example: null })
  emailVerifiedAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
