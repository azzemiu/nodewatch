import { type DatabaseTransaction, NO_SQL, sql, type SqlFragment } from '@nodewatch/db';
import { readSpecs } from '@nodewatch/domain';
import type {
  AssetAddress,
  AssetDetails,
  AssetListDetails,
  AssetOverview,
  PastPerson,
  TagReference,
} from '@nodewatch/shared';

/** Columns that every member of the workspace may see. */
type OverviewRow = Omit<AssetOverview<Date>, 'responsible'> & {
  responsibleId: string | null;
  responsibleFirstName: string | null;
  responsibleLastName: string | null;
};

/** Columns that need `assets:view-details`. A statement for others does not contain them. */
interface ListDetailsRow {
  externalInventoryNumber: string | null;
  locationId: string | null;
  locationName: string | null;
  tags: TagReference[];
  primaryAddress: AssetAddress | null;
}

interface DetailsRow extends Omit<ListDetailsRow, 'primaryAddress'> {
  description: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  specs: Record<string, unknown>;
  specsVersion: number;
  addresses: AssetAddress[];
  createdById: string | null;
  creatorFirstName: string | null;
  creatorLastName: string | null;
}

const OVERVIEW = sql`
  a.id, a."inventoryNumber", a.name, a.type::text AS type, a.status::text AS status,
  a."statusChangedAt", a.criticality::text AS criticality, a.environment::text AS environment,
  a."createdAt", a."updatedAt", a."archivedAt", a.version, a."ownerId" AS "responsibleId",
  owner."firstName" AS "responsibleFirstName", owner."lastName" AS "responsibleLastName"`;

const ADDRESS = sql`jsonb_build_object(
  'kind', d.kind, 'value', d.value, 'port', d.port, 'label', d.label)`;

/** Shared by the list and the details. */
const TECHNICAL = sql`,
  a."externalInventoryNumber", location.id AS "locationId", location.name AS "locationName",
  coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) ORDER BY t."nameKey")
    FROM "AssetTag" x JOIN "Tag" t ON t."workspaceId" = x."workspaceId" AND t.id = x."tagId"
    WHERE x."workspaceId" = a."workspaceId" AND x."assetId" = a.id), '[]') AS tags`;

const LOCATION = sql`
  LEFT JOIN "Location" location
    ON location."workspaceId" = a."workspaceId" AND location.id = a."locationId"`;

/** What a statement reads in addition to the overview. */
const DETAILS = {
  none: { columns: NO_SQL, joins: NO_SQL },
  list: {
    columns: sql`${TECHNICAL},
      (SELECT ${ADDRESS} FROM "AssetAddress" d
        WHERE d."workspaceId" = a."workspaceId" AND d."assetId" = a.id
        ORDER BY d.position LIMIT 1) AS "primaryAddress"`,
    joins: LOCATION,
  },
  full: {
    columns: sql`${TECHNICAL},
      a.description, a.manufacturer, a.model, a."serialNumber", a.specs, a."specsVersion",
      coalesce((SELECT jsonb_agg(${ADDRESS} ORDER BY d.position) FROM "AssetAddress" d
        WHERE d."workspaceId" = a."workspaceId" AND d."assetId" = a.id), '[]') AS addresses,
      a."createdById", creator."firstName" AS "creatorFirstName",
      creator."lastName" AS "creatorLastName"`,
    // Only people who are still members are named.
    joins: sql`${LOCATION}
      LEFT JOIN "Membership" m ON m."workspaceId" = a."workspaceId" AND m."userId" = a."createdById"
      LEFT JOIN "User" creator ON creator.id = m."userId"`,
  },
} as const;

/**
 * Reads assets with everything that an answer needs, in one statement. Technical columns are not
 * even read for people who may not see them.
 *
 * @param ids A statement that returns the IDs, which has to be limited to the workspace itself.
 */
export function selectAssets<Details extends keyof typeof DETAILS>(
  db: DatabaseTransaction,
  { workspaceId, ids, order, details }: AssetSelection<Details>,
): Promise<AssetRow<Details>[]> {
  const { columns, joins } = DETAILS[details];
  return db.$queryRaw<AssetRow<Details>[]>`
    WITH page AS MATERIALIZED (${ids})
    SELECT ${OVERVIEW}${columns}
    FROM page
      JOIN "Asset" a ON a."workspaceId" = ${workspaceId}::uuid AND a.id = page.id
      LEFT JOIN "User" owner ON owner.id = a."ownerId"
      ${joins}
    ORDER BY ${order}`;
}

interface AssetSelection<Details> {
  workspaceId: string;
  ids: SqlFragment;
  order: SqlFragment;
  details: Details;
}

export type AssetRow<Details extends keyof typeof DETAILS> = OverviewRow &
  { none: unknown; list: ListDetailsRow; full: DetailsRow }[Details];

/*
 * The functions below name every field of an answer. Never spread a row into one: TypeScript accepts
 * additional properties of a row, and a new column would reach people who may not see it.
 */

export function toOverview(row: OverviewRow): AssetOverview<Date> {
  return {
    id: row.id,
    inventoryNumber: row.inventoryNumber,
    name: row.name,
    type: row.type,
    status: row.status,
    statusChangedAt: row.statusChangedAt,
    criticality: row.criticality,
    environment: row.environment,
    responsible:
      row.responsibleId === null
        ? null
        : {
            userId: row.responsibleId,
            firstName: row.responsibleFirstName ?? '',
            lastName: row.responsibleLastName ?? '',
          },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
    version: row.version,
  };
}

const toAddress = ({ kind, value, port, label }: AssetAddress): AssetAddress => ({
  kind,
  value,
  port,
  label,
});
const toLocation = ({ locationId: id, locationName: name }: DetailsRow | ListDetailsRow) =>
  id === null ? null : { id, name: name ?? '' };
const toTags = (tags: TagReference[]): TagReference[] => tags.map(({ id, name }) => ({ id, name }));

export function toListDetails(row: ListDetailsRow): AssetListDetails {
  return {
    externalInventoryNumber: row.externalInventoryNumber,
    location: toLocation(row),
    tags: toTags(row.tags),
    primaryAddress: row.primaryAddress && toAddress(row.primaryAddress),
  };
}

function toCreator(row: DetailsRow): PastPerson | null {
  const { createdById: userId, creatorFirstName: firstName, creatorLastName: lastName } = row;
  if (userId === null) return null;
  if (firstName === null || lastName === null) return { isMember: false };
  return { isMember: true, userId, firstName, lastName };
}

export function toDetails(row: DetailsRow): AssetDetails {
  return {
    externalInventoryNumber: row.externalInventoryNumber,
    description: row.description,
    location: toLocation(row),
    tags: toTags(row.tags),
    manufacturer: row.manufacturer,
    model: row.model,
    serialNumber: row.serialNumber,
    specs: readSpecs(row.specs, row.specsVersion).specs,
    addresses: row.addresses.map(toAddress),
    createdBy: toCreator(row),
  };
}
