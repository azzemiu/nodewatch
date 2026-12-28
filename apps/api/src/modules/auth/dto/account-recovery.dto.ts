import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import type {
  ChangePasswordRequest,
  EmailRequest,
  MessageResponse,
  ResetPasswordRequest,
  VerifyEmailRequest,
} from '@nodewatch/shared';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { EmailField, ExistingPasswordField, NewPasswordField } from './account.dto.js';

/** The format is not checked, so that every wrong token gets the same answer. */
export function TokenField() {
  return applyDecorators(
    ApiProperty({
      example: 'token-from-the-email',
      maxLength: 128,
      description: 'The value after "token=" in the link',
    }),
    MaxLength(128),
    IsNotEmpty(),
    IsString(),
  );
}

export class VerifyEmailDto implements VerifyEmailRequest {
  @TokenField()
  token!: string;
}

export class EmailDto implements EmailRequest {
  @EmailField()
  email!: string;
}

export class ResetPasswordDto implements ResetPasswordRequest {
  @TokenField()
  token!: string;

  @NewPasswordField('A sufficiently long new passphrase')
  newPassword!: string;
}

export class ChangePasswordDto implements ChangePasswordRequest {
  @ExistingPasswordField()
  currentPassword!: string;

  @NewPasswordField('A sufficiently long new passphrase')
  newPassword!: string;
}

export class MessageDto implements MessageResponse {
  @ApiProperty({ description: 'Text for people. Do not use it for client logic' })
  message!: string;
}
