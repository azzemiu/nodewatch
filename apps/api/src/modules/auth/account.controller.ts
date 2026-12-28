import { Body, Controller, HttpCode, HttpStatus, Post, Res, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiErrors } from '../../common/openapi/api-errors.decorator.js';
import { type AuthenticatedUser, CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import {
  ChangePasswordDto,
  EmailDto,
  MessageDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/account-recovery.dto.js';
import { EmailVerificationService } from './email-verification.service.js';
import { RateLimit, RateLimitGuard } from './guards/rate-limit.guard.js';
import { PasswordManagementService } from './password-management.service.js';
import { RefreshCookieService } from './services/refresh-cookie.service.js';

const INVALID_TOKEN = 'Invalid data, or the token is unknown, used, replaced or expired';

@ApiTags('Authentication')
@ApiErrors({ 429: 'Too many attempts', 500: 'Unexpected error', 503: 'No database connection' })
@UseGuards(RateLimitGuard)
@Controller({ path: 'auth', version: '1' })
export class AccountController {
  constructor(
    private readonly verification: EmailVerificationService,
    private readonly passwords: PasswordManagementService,
    private readonly cookie: RefreshCookieService,
  ) {}

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['tokenPerIp'])
  @ApiOperation({ summary: 'Verify an email address with the token from the email' })
  @ApiOkResponse({ type: MessageDto })
  @ApiErrors({ 400: INVALID_TOKEN })
  async verifyEmail(@Body() { token }: VerifyEmailDto): Promise<MessageDto> {
    await this.verification.verify(token);
    return { message: 'Your email address is verified.' };
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit(['emailPerIp', 'emailPerAccount'])
  @ApiOperation({
    summary: 'Request a new verification email',
    description:
      'The response is the same for unknown and verified addresses, and when a message was sent a moment ago. A new message makes earlier links invalid.',
  })
  @ApiAcceptedResponse({ type: MessageDto })
  @ApiErrors({ 400: 'Invalid data' })
  async resendVerification(@Body() { email }: EmailDto): Promise<MessageDto> {
    await this.verification.resend(email);
    return {
      message:
        'If an account with this email address needs verification, you will receive an email.',
    };
  }

  @Post('confirm-email')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit(['emailPerIp'])
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Request an email to confirm the address of the current user again',
    description:
      'Needed when the latest confirmation is too old to accept an invitation without its link. The token of the email belongs to `POST /auth/verify-email`. Requests within the cooldown send nothing.',
  })
  @ApiAcceptedResponse({ type: MessageDto })
  @ApiErrors({ 401: 'No valid access token' })
  async confirmEmail(@CurrentUser() { id }: AuthenticatedUser): Promise<MessageDto> {
    await this.verification.reconfirm(id);
    return { message: 'You will receive an email, unless one was sent a moment ago.' };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit(['emailPerIp', 'emailPerAccount'])
  @ApiOperation({
    summary: 'Request an email to reset a password',
    description:
      'The response is the same whether or not the account exists. The password and the sessions stay as they are until the token is used.',
  })
  @ApiAcceptedResponse({ type: MessageDto })
  @ApiErrors({ 400: 'Invalid data' })
  async forgotPassword(@Body() { email }: EmailDto): Promise<MessageDto> {
    await this.passwords.requestReset(email);
    return {
      message:
        'If an account exists with this email address, you will receive password reset instructions.',
    };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['tokenPerIp'])
  @ApiOperation({
    summary: 'Set a new password with the token from the email',
    description: 'Ends all sessions of the account. Does not sign in.',
  })
  @ApiOkResponse({ type: MessageDto })
  @ApiErrors({ 400: INVALID_TOKEN })
  async resetPassword(@Body() { token, newPassword }: ResetPasswordDto): Promise<MessageDto> {
    await this.passwords.reset(token, newPassword);
    return { message: 'Your password has been changed. Sign in with the new password.' };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['passwordChangePerUser'])
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change the password of the current user',
    description: 'Ends all sessions, including the current one, and removes the refresh cookie.',
  })
  @ApiOkResponse({ type: MessageDto })
  @ApiErrors({
    400: 'Invalid data, wrong current password, or a new password that is not different',
    401: 'No valid access token',
  })
  async changePassword(
    @Body() { currentPassword, newPassword }: ChangePasswordDto,
    @CurrentUser() { id }: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<MessageDto> {
    await this.passwords.change(id, currentPassword, newPassword);
    this.cookie.clear(response);
    return { message: 'Your password has been changed. Sign in with the new password.' };
  }
}
