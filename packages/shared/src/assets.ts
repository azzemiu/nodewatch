/**
 * Contracts of the asset registry. Those of locations, tags and relationships have no endpoint yet.
 *
 * What everybody in the workspace may see and what needs `assets:view-details` are separate types.
 * An answer has `details: null` for everybody else, so no code can send a technical field by
 * accident as one of many optional ones.
 */

/** Follows from the type and is never stored. */
export type AssetCategory = 'HARDWARE' | 'VIRTUAL' | 'SERVICE';

export type HardwareType =
  | 'SERVER'
  | 'DESKTOP'
  | 'LAPTOP'
  | 'ROUTER'
  | 'SWITCH'
  | 'FIREWALL'
  | 'ACCESS_POINT'
  | 'PRINTER'
  | 'CAMERA'
  | 'STORAGE'
  | 'UPS'
  | 'OTHER_HARDWARE';

export type VirtualType =
  'VIRTUAL_MACHINE' | 'CONTAINER' | 'KUBERNETES_CLUSTER' | 'CLOUD_INSTANCE' | 'OTHER_VIRTUAL';

export type ServiceType =
  'WEBSITE' | 'API' | 'DATABASE' | 'APPLICATION' | 'DNS' | 'MAIL' | 'WORKER' | 'OTHER_SERVICE';

export type AssetType = HardwareType | VirtualType | ServiceType;

/** Whether it is in use, as a person says. Neither its health nor whether it is archived. */
export type AssetStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE' | 'RETIRED';

/** How bad it is when it fails. */
export type AssetCriticality = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type AssetEnvironment = 'PRODUCTION' | 'STAGING' | 'DEVELOPMENT' | 'TESTING' | 'OTHER';

/** `IP` is IPv4 or IPv6. */
export type AddressKind = 'HOSTNAME' | 'IP' | 'MAC' | 'URL';

/** In the canonical form. The first one of an asset is its primary address. */
export interface AssetAddress {
  kind: AddressKind;
  value: string;
  /** Only for host names and IP addresses. A URL contains its own. */
  port: number | null;
  /** A short note, such as "Management". */
  label: string | null;
}

export type ProcessorArchitecture = 'X86' | 'X86_64' | 'ARM64' | 'OTHER';
export type PrintTechnology = 'LASER' | 'INKJET' | 'THERMAL' | 'OTHER';
export type ApiStyle = 'REST' | 'GRAPHQL' | 'GRPC' | 'SOAP' | 'OTHER';

/**
 * All technical fields that are not columns. Which ones a type has, their units and their limits
 * are defined in `packages/domain`. There is no field for passwords, keys or other secrets.
 */
export interface AssetSpecs {
  cpu?: string;
  cpuCores?: number;
  architecture?: ProcessorArchitecture;
  memoryGb?: number;
  storageGb?: number;
  operatingSystem?: string;
  osVersion?: string;
  firmwareVersion?: string;
  portCount?: number;
  printTechnology?: PrintTechnology;
  printsInColor?: boolean;
  capacityVa?: number;
  image?: string;
  nodeCount?: number;
  apiStyle?: ApiStyle;
  software?: string;
  softwareVersion?: string;
  provider?: string;
  region?: string;
}

/** Without an email address, which needs `members:view-emails`. */
export interface AssetPerson {
  userId: string;
  firstName: string;
  lastName: string;
}

/** Somebody in the past. People who have left the workspace are not named. */
export type PastPerson = ({ isMember: true } & AssetPerson) | { isMember: false };

/** Safe for everybody. Use it wherever something else names an asset, such as a task or an incident. */
export interface AssetReference {
  id: string;
  /** Without the prefix. Shown as `A-142`. */
  inventoryNumber: number;
  name: string;
  type: AssetType;
}

export interface LocationReference {
  id: string;
  name: string;
}

export interface TagReference {
  id: string;
  name: string;
}

/** What every member of the workspace sees, also a Viewer. Never add a technical field here. */
export interface AssetOverview<Timestamp = string> extends AssetReference {
  status: AssetStatus;
  statusChangedAt: Timestamp;
  criticality: AssetCriticality;
  environment: AssetEnvironment | null;
  responsible: AssetPerson | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  archivedAt: Timestamp | null;
  /** Send it with a change. A newer one in the database means that somebody else was faster. */
  version: number;
}

/** Needs `assets:view-details`. */
export interface AssetDetails {
  /** The number that the organization uses itself. Not the generated `inventoryNumber`. */
  externalInventoryNumber: string | null;
  description: string | null;
  location: LocationReference | null;
  tags: TagReference[];
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  specs: AssetSpecs;
  /** At most 20, the primary one first. */
  addresses: AssetAddress[];
  /** Null when nobody knows, for assets from before this was recorded. */
  createdBy: PastPerson | null;
}

export interface AssetResponse<Timestamp = string> {
  asset: AssetOverview<Timestamp>;
  /** Null without `assets:view-details`. */
  details: AssetDetails | null;
}

/** The part of the details that a list shows. Needs `assets:view-details`. */
export interface AssetListDetails {
  externalInventoryNumber: string | null;
  location: LocationReference | null;
  tags: TagReference[];
  primaryAddress: AssetAddress | null;
}

export interface AssetListItem<Timestamp = string> {
  asset: AssetOverview<Timestamp>;
  /** Null without `assets:view-details`. */
  details: AssetListDetails | null;
}

export interface AssetListResponse<Timestamp = string> {
  items: AssetListItem<Timestamp>[];
  /** Send it as `cursor` to get the next page. Null on the last page. */
  nextCursor: string | null;
}

/**
 * Several values of one filter mean "or", several filters mean "and". Several tags mean "and".
 * Filters by technical information are refused without `assets:view-details`, because the result
 * would tell what the answer hides.
 */
export interface AssetFilters {
  /** Finds names and numbers, and technical fields for those who may see them. */
  search?: string;
  category?: AssetCategory[];
  type?: AssetType[];
  status?: AssetStatus[];
  criticality?: AssetCriticality[];
  environment?: AssetEnvironment[];
  /** The ID of a member, or `NOBODY`. */
  responsible?: string;
  /** Includes the locations below it. */
  location?: string;
  tag?: string[];
  /** Shows archived assets instead of the others. */
  archived?: boolean;
}

/** Only fields of `AssetOverview`, because an order reveals the values. */
export type AssetSortField = 'name' | 'inventoryNumber' | 'updatedAt' | 'criticality';

export interface AssetListQuery extends AssetFilters {
  /** By name unless told otherwise. */
  sort?: AssetSortField;
  /** `asc` begins with `CRITICAL`. Without it, `updatedAt` begins with the latest change. */
  direction?: 'asc' | 'desc';
  limit?: number;
  /** Belongs to one order and one set of filters, and is refused with others. */
  cursor?: string;
}

/** Everything that a person can enter, apart from the name and the type. */
interface AssetInput {
  /** A text, so that leading zeros stay. Unique in the workspace, without regard to case. */
  externalInventoryNumber: string | null;
  description: string | null;
  status: AssetStatus;
  criticality: AssetCriticality;
  environment: AssetEnvironment | null;
  responsibleId: string | null;
  locationId: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  /** The complete list in its order. */
  addresses: AssetAddress[];
  /** The complete list. */
  tagIds: string[];
}

export interface CreateAssetRequest extends Partial<AssetInput> {
  /** Chosen by the client and kept for every attempt, so that a repeated request creates nothing. */
  id: string;
  name: string;
  type: AssetType;
  specs?: AssetSpecs;
}

/** What is left out stays as it is. Assigning somebody is a change of `responsibleId`. */
export interface UpdateAssetRequest extends Partial<AssetInput> {
  /** The version that the form was opened with. */
  version: number;
  name?: string;
  type?: AssetType;
  /** Null empties a field. */
  specs?: { [Field in keyof AssetSpecs]?: AssetSpecs[Field] | null };
}

/** For archiving and restoring. Has no effect when the asset is already in that state. */
export interface ChangeAssetArchiveRequest {
  /** The version that the person has seen. */
  version: number;
}

export interface LocationResponse extends LocationReference {
  /** Null for a location at the top. */
  parentId: string | null;
}

export interface LocationListResponse {
  /** All of them, because their number is limited. */
  items: LocationResponse[];
}

export interface CreateLocationRequest {
  name: string;
  parentId: string | null;
}

/** What is left out stays as it is. Null moves the location to the top. */
export type UpdateLocationRequest = Partial<CreateLocationRequest>;

export interface TagListResponse {
  /** All of them, because their number is limited. */
  items: TagReference[];
}

export interface CreateTagRequest {
  name: string;
}

export type UpdateTagRequest = CreateTagRequest;

/** Read from the source to the target. `CONNECTED_TO` has no direction. */
export type RelationshipType = 'DEPENDS_ON' | 'RUNS_ON' | 'PART_OF' | 'CONNECTED_TO';

/** Seen from the asset in the address. `OUTGOING` means that this asset depends on the other one. */
export type RelationshipDirection = 'OUTGOING' | 'INCOMING';

/** Needs `assets:view-details`. */
export interface RelationshipResponse<Timestamp = string> {
  id: string;
  type: RelationshipType;
  /** Always `OUTGOING` for `CONNECTED_TO`. */
  direction: RelationshipDirection;
  /** The other asset. */
  asset: AssetReference & { archivedAt: Timestamp | null };
  createdAt: Timestamp;
}

export interface RelationshipListResponse<Timestamp = string> {
  /** All of them, because their number is limited. */
  items: RelationshipResponse<Timestamp>[];
}

export interface CreateRelationshipRequest {
  type: RelationshipType;
  direction: RelationshipDirection;
  /** The other asset. */
  assetId: string;
}

/** Why somebody is or is not responsible any more. */
export type ResponsibilityReason =
  'REQUESTED' | 'MEMBER_REMOVED' | 'MEMBER_LEFT' | 'MEMBER_BECAME_VIEWER';

/** What happened. Values that nobody can delete from the history are never part of it. */
export type AssetActivityChange =
  | { type: 'ASSET_CREATED'; assetType: AssetType }
  | {
      type: 'ASSET_UPDATED';
      /** Names of the changed fields that the user may see, without their values. */
      fields: string[];
      /** Whether fields were left out because the user may not see them. */
      hasHiddenFields: boolean;
    }
  | {
      type: 'ASSET_RESPONSIBLE_CHANGED';
      previous: PastPerson | null;
      responsible: PastPerson | null;
      reason: ResponsibilityReason;
    }
  | { type: 'ASSET_STATUS_CHANGED'; previous: AssetStatus; status: AssetStatus }
  | {
      type: 'ASSET_CRITICALITY_CHANGED';
      previous: AssetCriticality;
      criticality: AssetCriticality;
    }
  | { type: 'ASSET_ARCHIVED' | 'ASSET_RESTORED' }
  /** The next two are left out without `assets:view-details`. Null means deleted or none. */
  | {
      type: 'ASSET_LOCATION_CHANGED';
      previous: LocationReference | null;
      location: LocationReference | null;
    }
  | {
      type: 'RELATIONSHIP_ADDED' | 'RELATIONSHIP_REMOVED';
      relationship: RelationshipType;
      direction: RelationshipDirection;
      asset: AssetReference;
    };

export interface AssetActivityItem<Timestamp = string> {
  id: string;
  actor: PastPerson;
  occurredAt: Timestamp;
  change: AssetActivityChange;
}

export interface AssetActivityResponse<Timestamp = string> {
  /** The newest first. */
  items: AssetActivityItem<Timestamp>[];
  nextCursor: string | null;
}

/** The `code` of an error response, in addition to the general ones. */
export type AssetErrorCode =
  | 'ASSET_NOT_FOUND'
  /** The version is old. Load the asset again and compare. */
  | 'ASSET_CHANGED'
  | 'ASSET_ARCHIVED'
  /** The ID exists with other content. */
  | 'ASSET_ID_TAKEN'
  | 'ASSET_LIMIT_REACHED'
  /** Another asset of the workspace has it, maybe an archived one. */
  | 'EXTERNAL_INVENTORY_NUMBER_TAKEN'
  /** The new type does not know fields that have a value. They are named in `errors`. */
  | 'FIELDS_NOT_SUPPORTED'
  /** The person is a Viewer. */
  | 'MEMBER_CANNOT_RECEIVE_WORK'
  | 'LOCATION_NOT_FOUND'
  | 'LOCATION_CYCLE'
  | 'LOCATION_TOO_DEEP'
  | 'LOCATION_NOT_EMPTY'
  | 'LOCATION_LIMIT_REACHED'
  | 'TAG_NOT_FOUND'
  | 'TAG_LIMIT_REACHED'
  /** Another tag, or a location at the same place, has this name. */
  | 'NAME_TAKEN'
  | 'RELATIONSHIP_NOT_FOUND'
  | 'RELATIONSHIP_EXISTS'
  | 'RELATIONSHIP_CYCLE'
  /** The two types cannot be related in this way. */
  | 'RELATIONSHIP_NOT_SUPPORTED'
  | 'RELATIONSHIP_LIMIT_REACHED';
