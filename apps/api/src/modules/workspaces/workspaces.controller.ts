import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/openapi/api-errors.decorator.js';
import { type AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { RateLimit, RateLimitGuard } from '../auth/guards/rate-limit.guard.js';
import { RequireVerifiedEmail } from '../auth/guards/verified-email.guard.js';
import { CurrentWorkspace } from './access/current-workspace.decorator.js';
import { RequirePermission } from './access/require-permission.decorator.js';
import type { WorkspaceAccess } from './access/workspace-access.service.js';
import {
  CreateWorkspaceDto,
  DeletedWorkspaceDto,
  DeleteWorkspaceDto,
  UpdateWorkspaceDto,
  WorkspaceDto,
} from './workspace.dto.js';
import { describeWorkspace, WorkspacesService } from './workspaces.service.js';

@ApiTags('Workspaces')
@ApiBearerAuth()
@ApiErrors({
  401: 'No valid access token',
  500: 'Unexpected error',
  503: 'No database connection',
})
@UseGuards(RateLimitGuard)
@Controller({ path: 'workspaces', version: '1' })
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post()
  @RequireVerifiedEmail()
  @RateLimit(['workspacePerUser'])
  @ApiOperation({
    summary: 'Create a workspace',
    description: 'The current user becomes its owner. Needs a verified email address.',
  })
  @ApiCreatedResponse({ type: WorkspaceDto })
  @ApiErrors({ 400: 'Invalid data', 429: 'Too many attempts' })
  create(
    @Body() { name }: CreateWorkspaceDto,
    @CurrentUser() { id }: AuthenticatedUser,
  ): Promise<WorkspaceDto> {
    return this.workspaces.create(id, name);
  }

  @Get()
  @ApiOperation({
    summary: 'List the workspaces of the current user',
    description: 'Sorted by name. Deleted workspaces are left out.',
  })
  @ApiOkResponse({ type: [WorkspaceDto] })
  list(@CurrentUser() { id }: AuthenticatedUser): Promise<WorkspaceDto[]> {
    return this.workspaces.list(id);
  }

  @Get(':workspaceId')
  @RequirePermission('workspace:view')
  @ApiOperation({ summary: 'Get a workspace' })
  @ApiOkResponse({ type: WorkspaceDto })
  get(@CurrentWorkspace() workspace: WorkspaceAccess): WorkspaceDto {
    // The guard has just loaded it.
    return describeWorkspace({ id: workspace.workspaceId, ...workspace }, workspace.role);
  }

  @Patch(':workspaceId')
  @RequirePermission('workspace:manage')
  @RateLimit(['workspaceChangePerUser'])
  @ApiOperation({ summary: 'Rename a workspace' })
  @ApiOkResponse({ type: WorkspaceDto })
  @ApiErrors({ 400: 'Invalid data', 429: 'Too many changes' })
  update(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Body() { name }: UpdateWorkspaceDto,
  ): Promise<WorkspaceDto> {
    return this.workspaces.rename(workspace, name);
  }

  // Not DELETE, because many clients and proxies drop the body of such a request.
  @Post(':workspaceId/delete')
  @RequirePermission('workspace:delete')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['reauthenticationPerUser'])
  @ApiOperation({
    summary: 'Delete a workspace',
    description:
      'Ends the access of all members at once. The owner can restore it for 30 days. Needs the name of the workspace and the password of the user.',
  })
  @ApiOkResponse({ type: DeletedWorkspaceDto })
  @ApiErrors({ 400: 'Invalid data, wrong password or wrong name', 429: 'Too many attempts' })
  delete(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Body() body: DeleteWorkspaceDto,
  ): Promise<DeletedWorkspaceDto> {
    return this.workspaces.delete(workspace, body);
  }
}
