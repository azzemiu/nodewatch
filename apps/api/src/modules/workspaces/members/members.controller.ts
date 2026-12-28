import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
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
import { RateLimit, RateLimitGuard } from '../../auth/guards/rate-limit.guard.js';
import { CurrentWorkspace } from '../access/current-workspace.decorator.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import type { WorkspaceAccess } from '../access/workspace-access.service.js';
import { WorkspaceDto } from '../workspace.dto.js';
import {
  ChangeMemberRoleDto,
  MemberDto,
  MemberListDto,
  MemberQueryDto,
  MemberRoleChangeDto,
  TransferOwnershipDto,
  UnassignedWorkDto,
} from './member.dto.js';
import { MemberDirectoryService } from './member-directory.service.js';
import { MembersService } from './members.service.js';

@ApiTags('Workspace members')
@ApiBearerAuth()
@ApiErrors({
  401: 'No valid access token',
  500: 'Unexpected error',
  503: 'No database connection',
})
@UseGuards(RateLimitGuard)
@Controller({ path: 'workspaces/:workspaceId', version: '1' })
export class MembersController {
  constructor(
    private readonly directory: MemberDirectoryService,
    private readonly members: MembersService,
  ) {}

  @Get('members')
  @RequirePermission('workspace:view')
  @ApiOperation({
    summary: 'List the members of a workspace',
    description: 'Sorted by name. Only owners and admins see the email addresses of others.',
  })
  @ApiOkResponse({ type: MemberListDto })
  @ApiErrors({ 400: 'Invalid query' })
  list(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Query() query: MemberQueryDto,
  ): Promise<MemberListDto> {
    return this.directory.list(workspace, query);
  }

  @Get('members/:userId')
  @RequirePermission('workspace:view')
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({ summary: 'Get a member of a workspace' })
  @ApiOkResponse({ type: MemberDto })
  @ApiErrors({ 404: 'No access to the workspace, or the person is not a member' })
  get(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('userId') userId: string,
  ): Promise<MemberDto> {
    return this.directory.get(workspace, userId);
  }

  @Patch('members/:userId')
  @RequirePermission('members:manage')
  @RateLimit(['workspaceChangePerUser'])
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({
    summary: 'Change the role of a member',
    description:
      'Admins manage members and viewers, the owner also admins. A new viewer loses unfinished tasks and all assets.',
  })
  @ApiOkResponse({ type: MemberRoleChangeDto })
  @ApiErrors({
    400: 'Invalid role',
    403: 'The role of the user does not allow this change',
    404: 'No access to the workspace, or the person is not a member',
    409: 'The own role cannot be changed',
    429: 'Too many changes',
  })
  changeRole(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('userId') userId: string,
    @Body() { role }: ChangeMemberRoleDto,
  ): Promise<MemberRoleChangeDto> {
    return this.members.changeRole(workspace, userId, role);
  }

  @Delete('members/:userId')
  @RequirePermission('members:manage')
  @RateLimit(['workspaceChangePerUser'])
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({
    summary: 'Remove a member',
    description:
      'Ends the access at once. All tasks and assets lose this person, and their pending invitations are revoked.',
  })
  @ApiOkResponse({ type: UnassignedWorkDto })
  @ApiErrors({
    403: 'The role of the user does not allow removing this member',
    404: 'No access to the workspace, or the person is not a member',
    409: 'Users cannot remove themselves',
    429: 'Too many changes',
  })
  remove(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('userId') userId: string,
  ): Promise<UnassignedWorkDto> {
    return this.members.remove(workspace, userId);
  }

  @Post('leave')
  @RequirePermission('workspace:view')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit(['workspaceChangePerUser'])
  @ApiOperation({ summary: 'Leave a workspace' })
  @ApiNoContentResponse({ description: 'The user is no longer a member' })
  @ApiErrors({
    409: 'The owner has to transfer or delete the workspace first',
    429: 'Too many changes',
  })
  leave(@CurrentWorkspace() workspace: WorkspaceAccess): Promise<void> {
    return this.members.leave(workspace);
  }

  @Post('transfer')
  @RequirePermission('ownership:transfer')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['reauthenticationPerUser'])
  @ApiOperation({
    summary: 'Make another member the owner',
    description:
      'The previous owner becomes an admin. Needs the name of the workspace and the password of the user.',
  })
  @ApiOkResponse({ type: WorkspaceDto, description: 'The workspace with the new own role' })
  @ApiErrors({
    400: 'Invalid data, wrong password or wrong name',
    404: 'No access to the workspace, or the person is not a member',
    409: 'The user owns the workspace already, or the member has no verified email address',
    429: 'Too many attempts',
  })
  transferOwnership(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Body() body: TransferOwnershipDto,
  ): Promise<WorkspaceDto> {
    return this.members.transferOwnership(workspace, body);
  }
}
