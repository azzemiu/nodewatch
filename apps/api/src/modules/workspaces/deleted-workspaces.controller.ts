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
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../../common/openapi/api-errors.decorator.js';
import { type AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { RateLimit, RateLimitGuard } from '../auth/guards/rate-limit.guard.js';
import { DeletedWorkspaceDto, RestoreWorkspaceDto, WorkspaceDto } from './workspace.dto.js';
import { WorkspaceRecoveryService } from './workspace-recovery.service.js';

/**
 * Not below `/workspaces`, so that the guard of active workspaces needs no exception for
 * deleted ones. `WorkspaceRecoveryService` checks the owner.
 */
@ApiTags('Deleted workspaces')
@ApiBearerAuth()
@ApiErrors({
  401: 'No valid access token',
  500: 'Unexpected error',
  503: 'No database connection',
})
@UseGuards(RateLimitGuard)
@Controller({ path: 'deleted-workspaces', version: '1' })
export class DeletedWorkspacesController {
  constructor(private readonly recovery: WorkspaceRecoveryService) {}

  @Get()
  @ApiOperation({
    summary: 'List the deleted workspaces that the current user can restore',
    description: 'Only those that the user owns, for 30 days. The latest deletion comes first.',
  })
  @ApiOkResponse({ type: [DeletedWorkspaceDto] })
  list(@CurrentUser() { id }: AuthenticatedUser): Promise<DeletedWorkspaceDto[]> {
    return this.recovery.list(id);
  }

  @Post(':deletedWorkspaceId/restore')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['reauthenticationPerUser'])
  @ApiParam({ name: 'deletedWorkspaceId', format: 'uuid' })
  @ApiOperation({
    summary: 'Restore a deleted workspace with all its members and content',
    description:
      'Needs the password of the user. Invitations were revoked by the deletion and stay revoked.',
  })
  @ApiOkResponse({ type: WorkspaceDto })
  @ApiErrors({
    400: 'Wrong password',
    404: 'The user owns no deleted workspace with this ID',
    409: 'The 30 days are over',
    429: 'Too many attempts',
  })
  restore(
    @Param('deletedWorkspaceId') workspaceId: string,
    @CurrentUser() { id }: AuthenticatedUser,
    @Body() { currentPassword }: RestoreWorkspaceDto,
  ): Promise<WorkspaceDto> {
    return this.recovery.restore(workspaceId, id, currentPassword);
  }
}
