import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ErrorResponseDto } from '../../common/errors/error-response.dto.js';
import { ApiErrors } from '../../common/openapi/api-errors.decorator.js';
import { RateLimit, RateLimitGuard } from '../auth/guards/rate-limit.guard.js';
import { CurrentWorkspace } from '../workspaces/access/current-workspace.decorator.js';
import { RequirePermission } from '../workspaces/access/require-permission.decorator.js';
import type { WorkspaceAccess } from '../workspaces/access/workspace-access.service.js';
import { AssetActivityService } from './asset-activity.service.js';
import { AssetDirectoryService } from './asset-directory.service.js';
import {
  CONFLICT_EXAMPLES,
  CREATE_EXAMPLES,
  LIST_EXAMPLES,
  RESPONSE_EXAMPLES,
  UPDATE_EXAMPLES,
} from './asset-examples.js';
import { AssetActivityQueryDto, AssetQueryDto } from './asset-query.dto.js';
import { ChangeAssetArchiveDto, CreateAssetDto, UpdateAssetDto } from './asset-request.dto.js';
import { AssetActivityDto, AssetDto, AssetListDto } from './asset.dto.js';
import { AssetsService } from './assets.service.js';

const NOT_FOUND = 'No access to the workspace, or the asset does not exist in it';
const json = (type: Parameters<typeof getSchemaPath>[0], examples: object) => ({
  'application/json': { schema: { $ref: getSchemaPath(type) }, examples: { ...examples } },
});

@ApiTags('Assets')
@ApiBearerAuth()
@ApiExtraModels(AssetDto, AssetListDto, ErrorResponseDto)
@ApiErrors({
  401: 'No valid access token',
  500: 'Unexpected error',
  503: 'No database connection, or simultaneous changes that blocked each other',
})
@UseGuards(RateLimitGuard)
@Controller({ path: 'workspaces/:workspaceId/assets', version: '1' })
export class AssetsController {
  constructor(
    private readonly assets: AssetsService,
    private readonly directory: AssetDirectoryService,
    private readonly history: AssetActivityService,
  ) {}

  @Post()
  @RequirePermission('assets:manage')
  @RateLimit(['assetChangePerUser'])
  @ApiOperation({
    summary: 'Create an asset',
    description:
      'Only stores what is sent. Nothing connects to the addresses, and no monitor, incident or task is created. Repeat the request with the same `id` after a lost answer: it returns the existing asset with 200 and changes nothing.',
  })
  @ApiBody({ type: CreateAssetDto, examples: CREATE_EXAMPLES })
  @ApiCreatedResponse({
    description: 'The new asset',
    content: json(AssetDto, { details: RESPONSE_EXAMPLES.details }),
  })
  @ApiOkResponse({ type: AssetDto, description: 'An earlier attempt has created this asset' })
  @ApiErrors({
    400: 'Invalid data. `errors` names each field, such as `specs.memoryGb` or `addresses.0.value`',
    404: 'No access to the workspace, or `MEMBER_NOT_FOUND`, `LOCATION_NOT_FOUND`, `TAG_NOT_FOUND`',
    409: '`ASSET_ID_TAKEN`, `EXTERNAL_INVENTORY_NUMBER_TAKEN`, `ASSET_LIMIT_REACHED` or `MEMBER_CANNOT_RECEIVE_WORK`',
    429: 'Too many changes',
  })
  async create(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Body() body: CreateAssetDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AssetDto> {
    const { response: asset, isNew } = await this.assets.create(workspace, body);
    if (!isNew) response.status(HttpStatus.OK);
    return asset;
  }

  @Get()
  @RequirePermission('workspace:view')
  @ApiOperation({
    summary: 'List the assets of a workspace',
    description:
      'Several values of one filter mean "or", several filters mean "and". For example `?category=HARDWARE&criticality=CRITICAL&criticality=HIGH&sort=updatedAt`. For the next page, repeat the request with `cursor`.',
  })
  @ApiOkResponse({ description: 'One page', content: json(AssetListDto, LIST_EXAMPLES) })
  @ApiErrors({
    400: 'Invalid filter, order or cursor. A cursor belongs to its workspace, order and filters',
    403: 'A viewer used a filter that needs `assets:view-details`. `errors` names it',
  })
  list(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Query() query: AssetQueryDto,
  ): Promise<AssetListDto> {
    return this.directory.list(workspace, query);
  }

  @Get(':assetId')
  @RequirePermission('workspace:view')
  @ApiParam({ name: 'assetId', format: 'uuid' })
  @ApiOperation({ summary: 'Get an asset', description: 'Also when it is archived.' })
  @ApiOkResponse({ description: 'The asset', content: json(AssetDto, RESPONSE_EXAMPLES) })
  @ApiErrors({ 404: NOT_FOUND })
  get(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('assetId') assetId: string,
  ): Promise<AssetDto> {
    return this.directory.get(workspace, assetId);
  }

  @Patch(':assetId')
  @RequirePermission('assets:manage')
  @RateLimit(['assetChangePerUser'])
  @ApiParam({ name: 'assetId', format: 'uuid' })
  @ApiOperation({
    summary: 'Change an asset',
    description:
      'What is left out stays as it is, and null empties a field. `addresses` and `tagIds` replace the whole list, `specs` only the fields that it contains. A request that changes nothing keeps the version and adds nothing to the history. Number, creator and dates cannot be changed.',
  })
  @ApiBody({ type: UpdateAssetDto, examples: UPDATE_EXAMPLES })
  @ApiOkResponse({
    description: 'The changed asset with its new version',
    content: json(AssetDto, { details: RESPONSE_EXAMPLES.details }),
  })
  @ApiErrors({
    400: 'Invalid data. `errors` names each field',
    404: `${NOT_FOUND}. Also \`MEMBER_NOT_FOUND\`, \`LOCATION_NOT_FOUND\` and \`TAG_NOT_FOUND\``,
    429: 'Too many changes',
  })
  @ApiResponse({
    status: 409,
    description:
      'The state of the asset does not allow the change. Also `MEMBER_CANNOT_RECEIVE_WORK`',
    content: json(ErrorResponseDto, CONFLICT_EXAMPLES),
  })
  update(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('assetId') assetId: string,
    @Body() body: UpdateAssetDto,
  ): Promise<AssetDto> {
    return this.assets.update(workspace, assetId, body);
  }

  @Post(':assetId/archive')
  @RequirePermission('assets:manage')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['assetChangePerUser'])
  @ApiParam({ name: 'assetId', format: 'uuid' })
  @ApiOperation({
    summary: 'Archive an asset',
    description:
      'Takes it out of the lists. Everything stays as it is, also the status and the responsible person, but nobody can change it until it is restored. Has no effect when it is archived already.',
  })
  @ApiOkResponse({ type: AssetDto })
  @ApiErrors({
    400: 'Invalid version',
    404: NOT_FOUND,
    409: '`ASSET_CHANGED`. Somebody has changed the asset since it was read',
    429: 'Too many changes',
  })
  archive(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('assetId') assetId: string,
    @Body() { version }: ChangeAssetArchiveDto,
  ): Promise<AssetDto> {
    return this.assets.setArchived(workspace, assetId, version, true);
  }

  @Post(':assetId/restore')
  @RequirePermission('assets:manage')
  @HttpCode(HttpStatus.OK)
  @RateLimit(['assetChangePerUser'])
  @ApiParam({ name: 'assetId', format: 'uuid' })
  @ApiOperation({
    summary: 'Restore an archived asset',
    description: 'Has no effect when it is not archived. Does not count towards the limit again.',
  })
  @ApiOkResponse({ type: AssetDto })
  @ApiErrors({
    400: 'Invalid version',
    404: NOT_FOUND,
    409: '`ASSET_CHANGED`. Somebody has changed the asset since it was read',
    429: 'Too many changes',
  })
  restore(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('assetId') assetId: string,
    @Body() { version }: ChangeAssetArchiveDto,
  ): Promise<AssetDto> {
    return this.assets.setArchived(workspace, assetId, version, false);
  }

  @Get(':assetId/activity')
  @RequirePermission('workspace:view')
  @ApiParam({ name: 'assetId', format: 'uuid' })
  @ApiOperation({
    summary: 'List the history of an asset',
    description:
      'The newest first. Contains names of changed fields, never their values. People who have left the workspace are not named.',
  })
  @ApiOkResponse({ type: AssetActivityDto })
  @ApiErrors({ 400: 'Invalid limit or cursor', 404: NOT_FOUND })
  activity(
    @CurrentWorkspace() workspace: WorkspaceAccess,
    @Param('assetId') assetId: string,
    @Query() query: AssetActivityQueryDto,
  ): Promise<AssetActivityDto> {
    return this.history.list(workspace, assetId, query);
  }
}
