import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../../common/openapi/api-errors.decorator.js';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../auth/decorators/current-user.decorator.js';
import { Public } from '../../auth/decorators/public.decorator.js';
import { RateLimit, RateLimitGuard } from '../../auth/guards/rate-limit.guard.js';
import { RequireVerifiedEmail } from '../../auth/guards/verified-email.guard.js';
import { WorkspaceDto } from '../workspace.dto.js';
import {
  AnswerInvitationDto,
  InvitationPreviewDto,
  InvitationTokenDto,
  ReceivedInvitationDto,
} from './invitation.dto.js';
import { ReceivedInvitationsService } from './received-invitations.service.js';

const FORBIDDEN =
  'The address is not verified, or it has to be confirmed again, or the link is for another account';
const CLOSED = 'The invitation is no longer pending';

/** Not below `/workspaces`, because the invited person is not a member yet. */
@ApiTags('Received invitations')
@ApiErrors({
  429: 'Too many attempts',
  500: 'Unexpected error',
  503: 'No database connection',
})
@UseGuards(RateLimitGuard)
@Controller({ path: 'invitations', version: '1' })
export class ReceivedInvitationsController {
  constructor(private readonly invitations: ReceivedInvitationsService) {}

  @Public()
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['tokenPerIp'])
  @ApiOperation({
    summary: 'Show the invitation of a link',
    description:
      'For people who are not signed in yet. Changes nothing, so mail scanners can do no harm. A `POST`, so that the token stays out of addresses and logs.',
  })
  @ApiOkResponse({ type: InvitationPreviewDto })
  @ApiErrors({ 400: 'The token is unknown or was replaced', 409: CLOSED })
  preview(@Body() { token }: InvitationTokenDto): Promise<InvitationPreviewDto> {
    return this.invitations.preview(token);
  }

  @Get()
  @ApiBearerAuth()
  @RequireVerifiedEmail()
  @RateLimit(['workspaceChangePerUser'])
  @ApiOperation({
    summary: 'List the pending invitations for the address of the current user',
    description:
      'With `EMAIL_CONFIRMATION_REQUIRED`, use `POST /auth/confirm-email` first. This does not mean that there are invitations.',
  })
  @ApiOkResponse({ type: [ReceivedInvitationDto] })
  @ApiErrors({ 401: 'No valid access token', 403: FORBIDDEN })
  list(@CurrentUser() { id }: AuthenticatedUser): Promise<ReceivedInvitationDto[]> {
    return this.invitations.list(id);
  }

  @Post(':invitationId/accept')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @RequireVerifiedEmail()
  @RateLimit(['workspaceChangePerUser'])
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiOperation({
    summary: 'Accept an invitation and join the workspace',
    description:
      'Send the token if the person used the link. Without it, the address must have been confirmed recently, and for the role ADMIN after the invitation was sent. Accepting again returns the workspace while the user is a member.',
  })
  @ApiOkResponse({ type: WorkspaceDto })
  @ApiErrors({
    400: 'The token was replaced or belongs to another invitation',
    401: 'No valid access token',
    403: FORBIDDEN,
    404: 'No such invitation for the address of the user',
    409: `${CLOSED}, the user is already a member, or the workspace is full`,
  })
  accept(
    @Param('invitationId') invitationId: string,
    @Body() { token }: AnswerInvitationDto,
    @CurrentUser() { id }: AuthenticatedUser,
  ): Promise<WorkspaceDto> {
    return this.invitations.accept(id, invitationId, token);
  }

  @Post(':invitationId/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @RequireVerifiedEmail()
  @RateLimit(['workspaceChangePerUser'])
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiOperation({ summary: 'Decline an invitation' })
  @ApiNoContentResponse({ description: 'The invitation can no longer be accepted' })
  @ApiErrors({
    400: 'The token was replaced or belongs to another invitation',
    401: 'No valid access token',
    403: FORBIDDEN,
    404: 'No such invitation for the address of the user',
    409: CLOSED,
  })
  decline(
    @Param('invitationId') invitationId: string,
    @Body() { token }: AnswerInvitationDto,
    @CurrentUser() { id }: AuthenticatedUser,
  ): Promise<void> {
    return this.invitations.decline(id, invitationId, token);
  }
}
