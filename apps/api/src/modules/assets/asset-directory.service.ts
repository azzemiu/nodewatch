import { Injectable } from '@nestjs/common';
import { type DatabaseTransaction, sql } from '@nodewatch/db';
import { forbiddenFilters, hasPermission, permissionsOf } from '@nodewatch/domain';
import type { AssetListResponse, AssetResponse } from '@nodewatch/shared';
import { parseUuid } from '../../common/validation/uuid.js';
import { DatabaseService } from '../../database/database.service.js';
import type { WorkspaceAccess } from '../workspaces/access/workspace-access.service.js';
import type { AssetQueryDto } from './asset-query.dto.js';
import { pageOf } from './asset-query.js';
import { selectAssets, toDetails, toListDetails, toOverview } from './asset-rows.js';
import { assetNotFound, filtersNotAllowed } from './errors.js';

/** Reads assets. What the reader may not see never leaves the database. */
@Injectable()
export class AssetDirectoryService {
  constructor(private readonly database: DatabaseService) {}

  async list(
    { workspaceId, role }: WorkspaceAccess,
    query: AssetQueryDto,
  ): Promise<AssetListResponse<Date>> {
    const permissions = permissionsOf(role);
    const forbidden = forbiddenFilters(query, permissions);
    if (forbidden.length > 0) throw filtersNotAllowed(forbidden);

    const { ids, order, cursorAfter } = pageOf(workspaceId, query, permissions);
    const db = this.database.client;
    const rows = hasPermission(role, 'assets:view-details')
      ? (await selectAssets(db, { workspaceId, ids, order, details: 'list' })).map((row) => ({
          row,
          details: toListDetails(row),
        }))
      : (await selectAssets(db, { workspaceId, ids, order, details: 'none' })).map((row) => ({
          row,
          details: null,
        }));
    // One more than needed shows whether there is another page.
    const page = rows.slice(0, query.limit);
    const last = rows.length > query.limit ? page.at(-1) : undefined;
    return {
      items: page.map(({ row, details }) => ({ asset: toOverview(row), details })),
      nextCursor: last ? cursorAfter(last.row) : null,
    };
  }

  /** @throws {ApiException} when the asset is not in this workspace. */
  async get(
    { workspaceId, role }: WorkspaceAccess,
    id: string,
    db: DatabaseTransaction = this.database.client,
  ): Promise<AssetResponse<Date>> {
    const assetId = parseUuid(id);
    if (!assetId) throw assetNotFound();
    const selection = { workspaceId, ids: sql`SELECT ${assetId}::uuid AS id`, order: sql`a.id` };
    if (hasPermission(role, 'assets:view-details')) {
      const [row] = await selectAssets(db, { ...selection, details: 'full' });
      if (!row) throw assetNotFound();
      return { asset: toOverview(row), details: toDetails(row) };
    }
    const [row] = await selectAssets(db, { ...selection, details: 'none' });
    if (!row) throw assetNotFound();
    return { asset: toOverview(row), details: null };
  }
}
