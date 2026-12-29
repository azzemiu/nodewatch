import { createHash } from 'node:crypto';
import { joinSql, NO_SQL, sql, type SqlFragment } from '@nodewatch/db';
import {
  ASSET_CRITICALITIES,
  type AssetSearchField,
  checkAddress,
  externalInventoryKey,
  parseInventoryNumber,
  searchFields,
  typesIn,
} from '@nodewatch/domain';
import type {
  AssetFilters,
  AssetListQuery,
  AssetSortField,
  WorkspacePermission,
} from '@nodewatch/shared';
import { isUUID } from 'class-validator';
import { decodeCursor, encodeCursor, isTimestamp } from '../../common/pagination.js';
import type { AssetRow } from './asset-rows.js';

const contains = (column: SqlFragment, text: string) =>
  sql`position(lower(${text}) IN lower(${column})) > 0`;

/** The entered text, and the stored form when it is a complete address, such as `08-00-2B-01-02-03`. */
function addressTexts(search: string): string[] {
  const complete = (['IP', 'MAC', 'HOSTNAME'] as const).map(
    (kind) => checkAddress(kind, search).value,
  );
  return [...new Set([search.toLowerCase(), ...complete])].filter((text) => text !== undefined);
}

/** How each field is searched. The text is never empty, and has no special characters. */
const SEARCHES: Record<
  AssetSearchField,
  (search: string, workspaceId: string) => SqlFragment | null
> = {
  name: (search) => contains(sql`a.name`, search),
  inventoryNumber: (search) => {
    const number = parseInventoryNumber(search);
    return number === null ? null : sql`a."inventoryNumber" = ${number}::int`;
  },
  externalInventoryNumber: (search) => {
    const key = externalInventoryKey(search);
    // An empty text would be part of every number.
    return key === '' ? null : sql`position(${key} IN a."externalInventoryKey") > 0`;
  },
  manufacturer: (search) => contains(sql`a.manufacturer`, search),
  model: (search) => contains(sql`a.model`, search),
  serialNumber: (search) => contains(sql`a."serialNumber"`, search),
  // Names the workspace itself. Otherwise PostgreSQL reads the addresses of all workspaces.
  addresses: (search, workspaceId) => sql`a.id IN (
    SELECT d."assetId" FROM "AssetAddress" d WHERE d."workspaceId" = ${workspaceId}::uuid
      AND (${joinSql(
        addressTexts(search).map((text) => sql`position(${text} IN lower(d.value)) > 0`),
        ' OR ',
      )}))`,
};

function searchCondition(
  search: string,
  workspaceId: string,
  permissions: readonly WorkspacePermission[],
): SqlFragment {
  const parts = searchFields(permissions)
    .map((field) => SEARCHES[field](search, workspaceId))
    .filter((part) => part !== null);
  return sql`(${joinSql(parts, ' OR ')})`;
}

/** The conditions of all filters. Refuse those that the user must not use before. */
function conditions(
  workspaceId: string,
  filters: AssetFilters,
  permissions: readonly WorkspacePermission[],
): SqlFragment[] {
  const { search, category, type, status, criticality, environment } = filters;
  const { responsible, location, tag, archived = false } = filters;
  const oneOf = (column: SqlFragment, values: readonly string[] | undefined) =>
    values && sql`${column}::text = ANY(${[...values]}::text[])`;
  return [
    sql`a."workspaceId" = ${workspaceId}::uuid`,
    archived ? sql`a."archivedAt" IS NOT NULL` : sql`a."archivedAt" IS NULL`,
    oneOf(sql`a.type`, category?.flatMap(typesIn)),
    oneOf(sql`a.type`, type),
    oneOf(sql`a.status`, status),
    oneOf(sql`a.criticality`, criticality),
    oneOf(sql`a.environment`, environment),
    responsible === 'NOBODY'
      ? sql`a."ownerId" IS NULL`
      : responsible && sql`a."ownerId" = ${responsible}::uuid`,
    location &&
      sql`a."locationId" IN (
        WITH RECURSIVE inside AS (
          SELECT id FROM "Location" WHERE "workspaceId" = ${workspaceId}::uuid AND id = ${location}::uuid
          UNION
          SELECT l.id FROM "Location" l JOIN inside ON l."parentId" = inside.id
            WHERE l."workspaceId" = ${workspaceId}::uuid)
        SELECT id FROM inside)`,
    tag &&
      sql`a.id IN (
        SELECT x."assetId" FROM "AssetTag" x
        WHERE x."workspaceId" = ${workspaceId}::uuid AND x."tagId" = ANY(${tag}::uuid[])
        GROUP BY x."assetId" HAVING count(*) = ${tag.length}::int)`,
    search && searchCondition(search, workspaceId, permissions),
  ].filter((part) => part !== undefined && part !== '');
}

interface SortDefinition {
  column: SqlFragment;
  defaultDirection: 'asc' | 'desc';
  /** The value of a row in a cursor. */
  write: (row: AssetRow<'none'>) => string;
  /** Checks a value of a cursor, which comes from the client. */
  isValid: (value: string) => boolean;
  /** The value as PostgreSQL compares it. */
  read: (value: string) => SqlFragment;
}

/** PostgreSQL orders criticalities as they are defined, so `CRITICAL` comes first. */
const SORTS: Record<AssetSortField, SortDefinition> = {
  name: {
    column: sql`a.name`,
    defaultDirection: 'asc',
    write: ({ name }) => name,
    isValid: () => true,
    read: (value) => sql`${value}::text`,
  },
  inventoryNumber: {
    column: sql`a."inventoryNumber"`,
    defaultDirection: 'asc',
    write: ({ inventoryNumber }) => String(inventoryNumber),
    isValid: (value) => /^\d{1,10}$/.test(value) && parseInventoryNumber(value) !== null,
    read: (value) => sql`${Number(value)}::int`,
  },
  updatedAt: {
    column: sql`a."updatedAt"`,
    defaultDirection: 'desc',
    write: ({ updatedAt }) => updatedAt.toISOString(),
    isValid: isTimestamp,
    read: (value) => sql`${new Date(value)}::timestamptz`,
  },
  criticality: {
    column: sql`a.criticality`,
    defaultDirection: 'asc',
    write: ({ criticality }) => criticality,
    isValid: (value) => Object.hasOwn(ASSET_CRITICALITIES, value),
    read: (value) => sql`${value}::text::"AssetCriticality"`,
  },
};

export interface AssetPage {
  /** Returns the IDs of one page, and one more when there is another page. */
  ids: SqlFragment;
  order: SqlFragment;
  cursorAfter: (row: AssetRow<'none'>) => string;
}

/**
 * Translates a request into SQL. The ID always decides last, so the order is the same for every
 * request, and a page continues exactly after the last row of the previous one.
 *
 * @throws {ApiException} when the cursor belongs to another workspace, order or set of filters.
 */
export function pageOf(
  workspaceId: string,
  { sort = 'name', direction, limit = 50, cursor, ...filters }: AssetListQuery,
  permissions: readonly WorkspacePermission[],
): AssetPage {
  const { column, defaultDirection, write, isValid, read } = SORTS[sort];
  const isAscending = (direction ?? defaultDirection) === 'asc';
  // A digest, because a cursor should not repeat what somebody has searched for.
  const context = createHash('sha256')
    .update(JSON.stringify([workspaceId, sort, isAscending, Object.entries(filters).sort()]))
    .digest('base64url')
    .slice(0, 16);

  let after = NO_SQL;
  if (cursor !== undefined) {
    const [, value, id] = decodeCursor<[string, string, string]>(
      cursor,
      ([given, position, last, ...rest]) =>
        given === context &&
        position !== undefined &&
        isValid(position) &&
        isUUID(last) &&
        rest.length === 0,
    );
    const operator = isAscending ? sql`>` : sql`<`;
    after = sql`AND (${column}, a.id) ${operator} (${read(value)}, ${id}::uuid)`;
  }
  const order = isAscending ? sql`${column}, a.id` : sql`${column} DESC, a.id DESC`;
  return {
    ids: sql`
      SELECT a.id FROM "Asset" a
      WHERE ${joinSql(conditions(workspaceId, filters, permissions), ' AND ')} ${after}
      ORDER BY ${order} LIMIT ${limit + 1}::int`,
    order,
    cursorAfter: (row) => encodeCursor([context, write(row), row.id]),
  };
}
