import type {
  AssetDetails,
  AssetFilters,
  AssetOverview,
  AssetSortField,
  WorkspacePermission,
} from '@nodewatch/shared';

const EVERYBODY = 'workspace:view';
const DETAILS = 'assets:view-details';
type AssetPermission = typeof EVERYBODY | typeof DETAILS;

export type AssetField = keyof AssetOverview | keyof AssetDetails;

/**
 * Who may see what. A field of a contract that is missing here is a compile error, and so is a
 * technical one with the wrong permission.
 *
 * The external inventory number belongs to another system and may follow a pattern that tells more
 * than intended. The description is free text, a location tells where a device stands, tags are
 * internal notes, and relationships describe the network. So all of them need the permission for
 * details.
 */
export const ASSET_FIELD_PERMISSIONS = {
  id: EVERYBODY,
  inventoryNumber: EVERYBODY,
  name: EVERYBODY,
  type: EVERYBODY,
  status: EVERYBODY,
  statusChangedAt: EVERYBODY,
  criticality: EVERYBODY,
  environment: EVERYBODY,
  responsible: EVERYBODY,
  createdAt: EVERYBODY,
  updatedAt: EVERYBODY,
  archivedAt: EVERYBODY,
  version: EVERYBODY,
  externalInventoryNumber: DETAILS,
  description: DETAILS,
  location: DETAILS,
  tags: DETAILS,
  manufacturer: DETAILS,
  model: DETAILS,
  serialNumber: DETAILS,
  specs: DETAILS,
  addresses: DETAILS,
  createdBy: DETAILS,
} as const satisfies Record<keyof AssetOverview, typeof EVERYBODY> &
  Record<keyof AssetDetails, typeof DETAILS>;

/** A filter tells whether a hidden value matches, so it needs the permission of its field. */
export const ASSET_FILTER_PERMISSIONS = {
  search: EVERYBODY,
  category: EVERYBODY,
  type: EVERYBODY,
  status: EVERYBODY,
  criticality: EVERYBODY,
  environment: EVERYBODY,
  responsible: EVERYBODY,
  archived: EVERYBODY,
  location: DETAILS,
  tag: DETAILS,
} as const satisfies Record<keyof AssetFilters, AssetPermission>;

/**
 * The order of a list, and the cursor that contains the last value, would reveal a hidden field. So
 * all of them are visible to everybody, and one that is not is a compile error.
 */
export const ASSET_SORT_PERMISSIONS = {
  name: ASSET_FIELD_PERMISSIONS.name,
  inventoryNumber: ASSET_FIELD_PERMISSIONS.inventoryNumber,
  updatedAt: ASSET_FIELD_PERMISSIONS.updatedAt,
  criticality: ASSET_FIELD_PERMISSIONS.criticality,
} as const satisfies Record<AssetSortField, typeof EVERYBODY>;

/** Names the filters of a request that the user must not use. Refuse the request if there are any. */
export function forbiddenFilters(
  filters: AssetFilters,
  permissions: readonly WorkspacePermission[],
): (keyof AssetFilters)[] {
  return (Object.keys(ASSET_FILTER_PERMISSIONS) as (keyof AssetFilters)[]).filter(
    (name) => filters[name] !== undefined && !permissions.includes(ASSET_FILTER_PERMISSIONS[name]),
  );
}

/** The description is never searched, because it can be long and says little about a match. */
export type AssetSearchField =
  | 'name'
  | 'inventoryNumber'
  | 'externalInventoryNumber'
  | 'manufacturer'
  | 'model'
  | 'serialNumber'
  | 'addresses';

const SEARCH_FIELDS: readonly AssetSearchField[] = [
  'name',
  'inventoryNumber',
  'externalInventoryNumber',
  'manufacturer',
  'model',
  'serialNumber',
  'addresses',
];

/** Where a search may look. Otherwise a Viewer could find out a serial number by trying. */
export function searchFields(permissions: readonly WorkspacePermission[]): AssetSearchField[] {
  return SEARCH_FIELDS.filter((field) => permissions.includes(ASSET_FIELD_PERMISSIONS[field]));
}
