import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../../common/openapi/api-errors.decorator.js';
import { RateLimit, RateLimitGuard } from '../../auth/guards/rate-limit.guard.js';
import { CurrentWorkspace } from '../access/current-workspace.decorator.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import type { WorkspaceAccess } from '../access/workspace-access.service.js';
import {
  CreateInvitationDto,
  InvitationDto,
  InvitationListDto,
  InvitationQueryDto,
} from './invitation.dto.js';
import { InvitationsService } from './invitations.service.js';

const FORBIDDEN = 'Only owners and admins manage invitations, and only the owner those of admins';
const NOT_FOUND = 'No access to the workspace, or it has no such invitation';

@ApiTags('Workspace invitations')
@ApiBearerAuth()
@ApiErrors({
  401: 'No valid access token',
  500: 'Unexpected error',
  503: 'No database connection',
})
@UseGuards(RateLimitGuard)
@RequirePermission('members:manage')
@Controller({ path: 'workspaces/:workspaceId/invitations', version: '1' })
export class WorkspaceInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  @ApiOperation({
    summary: 'List the invitations of a workspace',
    description:
      'The latest first. Invitations disappear 30 days after the end of their period. The response never contains links.',
  })
  @ApiOkResponse({ type: InvitationListDto })
  @ApiErrors({ 400: 'Invalid query' })
  list(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Query() query: InvitationQueryDto,
  ): Promise<InvitationListDto> {
    return this.invitations.list(workspace, query);
  }

  @Post()
  @RateLimit(['invitationPerUser', 'invitationPerWorkspace'])
  @ApiOperation({
    summary: 'Invite a person by email',
    description:
      'The email is sent after the response, so watch `delivery` in the list. The response is the same whether or not the address has an account.',
  })
  @ApiCreatedResponse({ type: InvitationDto })
  @ApiErrors({
    400: 'Invalid data',
    403: FORBIDDEN,
    409: 'The person is a member or has a pending invitation, or the workspace is full',
    429: 'Too many invitations, in general or to this address',
  })
  create(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Body() body: CreateInvitationDto,
  ): Promise<InvitationDto> {
    return this.invitations.create(workspace, body);
  }

  @Post(':invitationId/resend')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['invitationPerUser', 'invitationPerWorkspace'])
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiOperation({
    summary: 'Send an invitation again',
    description:
      'Makes the earlier link invalid and starts a new period, also for an expired invitation. The current user becomes the inviter.',
  })
  @ApiOkResponse({ type: InvitationDto })
  @ApiErrors({
    403: FORBIDDEN,
    404: NOT_FOUND,
    409: 'The invitation was accepted, declined or revoked, or the workspace is full',
    429: 'Too many invitations, in general or to this address',
  })
  resend(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('invitationId') invitationId: string,
  ): Promise<InvitationDto> {
    return this.invitations.resend(workspace, invitationId);
  }

  @Delete(':invitationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit(['workspaceChangePerUser'])
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiOperation({ summary: 'Revoke a pending invitation' })
  @ApiNoContentResponse({ description: 'The invitation can no longer be accepted' })
  @ApiErrors({
    403: FORBIDDEN,
    404: NOT_FOUND,
    409: 'The invitation is no longer pending',
    429: 'Too many changes',
  })
  revoke(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    return this.invitations.revoke(workspace, invitationId);
  }
}
