import type {
  AssetAddress,
  AssetCriticality,
  AssetEnvironment,
  AssetSpecs,
  AssetStatus,
  AssetType,
  RelationshipDirection,
  RelationshipType,
  ResponsibilityReason,
  WorkspacePermission,
} from '@nodewatch/shared';
import { ASSET_FIELD_PERMISSIONS } from './asset-access.js';

/** What `ASSET_UPDATED` can name. Everything else has an event of its own. */
export type UpdatedField =
  | 'name'
  | 'type'
  | 'environment'
  | 'externalInventoryNumber'
  | 'description'
  | 'manufacturer'
  | 'model'
  | 'serialNumber'
  | 'specs'
  | 'addresses'
  | 'tags';

/**
 * Events of an asset and what they record. They can never be deleted, so they contain IDs, names of
 * fields and values of fixed lists, but no text that a person has entered: a password that somebody
 * pasted into the wrong field would stay forever.
 */
export type AssetEvent =
  | { type: 'ASSET_CREATED'; metadata: { assetType: AssetType; responsibleId: string | null } }
  | { type: 'ASSET_UPDATED'; metadata: { fields: UpdatedField[] } }
  | {
      type: 'ASSET_RESPONSIBLE_CHANGED';
      metadata: {
        previousId: string | null;
        responsibleId: string | null;
        reason: ResponsibilityReason;
      };
    }
  | { type: 'ASSET_STATUS_CHANGED'; metadata: { previous: AssetStatus; status: AssetStatus } }
  | {
      type: 'ASSET_CRITICALITY_CHANGED';
      metadata: { previous: AssetCriticality; criticality: AssetCriticality };
    }
  | {
      type: 'ASSET_LOCATION_CHANGED';
      metadata: { previousId: string | null; locationId: string | null };
    }
  | { type: 'ASSET_ARCHIVED' | 'ASSET_RESTORED'; metadata: Record<string, never> }
  /** Each of the two assets gets one, with its own direction. */
  | {
      type: 'RELATIONSHIP_ADDED' | 'RELATIONSHIP_REMOVED';
      metadata: {
        relationship: RelationshipType;
        direction: RelationshipDirection;
        assetId: string;
      };
    };

/** Everything that a person can change, as it is stored. */
export interface AssetState {
  name: string;
  type: AssetType;
  environment: AssetEnvironment | null;
  externalInventoryNumber: string | null;
  description: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  specs: AssetSpecs;
  /** In their order, because the first one is the primary address. */
  addresses: readonly AssetAddress[];
  tagIds: readonly string[];
  status: AssetStatus;
  criticality: AssetCriticality;
  responsibleId: string | null;
  locationId: string | null;
}

/** The order of keys and tags has no meaning, so it must not look like a change. */
const sorted = (specs: AssetSpecs) =>
  JSON.stringify(Object.entries(specs).sort(([a], [b]) => (a < b ? -1 : 1)));
const listed = (addresses: readonly AssetAddress[]) =>
  JSON.stringify(addresses.map(({ kind, value, port, label }) => [kind, value, port, label]));

/**
 * The events of one change, at most one of each type. An empty list means that nothing has changed:
 * then write nothing and keep the version.
 */
export function assetChangeEvents(previous: AssetState, next: AssetState): AssetEvent[] {
  const changed: Record<UpdatedField, boolean> = {
    name: previous.name !== next.name,
    type: previous.type !== next.type,
    environment: previous.environment !== next.environment,
    externalInventoryNumber: previous.externalInventoryNumber !== next.externalInventoryNumber,
    description: previous.description !== next.description,
    manufacturer: previous.manufacturer !== next.manufacturer,
    model: previous.model !== next.model,
    serialNumber: previous.serialNumber !== next.serialNumber,
    specs: sorted(previous.specs) !== sorted(next.specs),
    addresses: listed(previous.addresses) !== listed(next.addresses),
    tags: [...previous.tagIds].sort().join() !== [...next.tagIds].sort().join(),
  };
  const fields = (Object.keys(changed) as UpdatedField[]).filter((field) => changed[field]);
  const events: AssetEvent[] = [];
  if (fields.length > 0) events.push({ type: 'ASSET_UPDATED', metadata: { fields } });
  if (previous.responsibleId !== next.responsibleId) {
    events.push({
      type: 'ASSET_RESPONSIBLE_CHANGED',
      metadata: {
        previousId: previous.responsibleId,
        responsibleId: next.responsibleId,
        reason: 'REQUESTED',
      },
    });
  }
  if (previous.status !== next.status) {
    events.push({
      type: 'ASSET_STATUS_CHANGED',
      metadata: { previous: previous.status, status: next.status },
    });
  }
  if (previous.criticality !== next.criticality) {
    events.push({
      type: 'ASSET_CRITICALITY_CHANGED',
      metadata: { previous: previous.criticality, criticality: next.criticality },
    });
  }
  if (previous.locationId !== next.locationId) {
    events.push({
      type: 'ASSET_LOCATION_CHANGED',
      metadata: { previousId: previous.locationId, locationId: next.locationId },
    });
  }
  return events;
}

/** Who may see an event at all. Use it in the query, so that pages do not have gaps. */
export const ASSET_EVENT_PERMISSIONS = {
  ASSET_CREATED: 'workspace:view',
  ASSET_UPDATED: 'workspace:view',
  ASSET_RESPONSIBLE_CHANGED: 'workspace:view',
  ASSET_STATUS_CHANGED: 'workspace:view',
  ASSET_CRITICALITY_CHANGED: 'workspace:view',
  ASSET_ARCHIVED: 'workspace:view',
  ASSET_RESTORED: 'workspace:view',
  ASSET_LOCATION_CHANGED: 'assets:view-details',
  RELATIONSHIP_ADDED: 'assets:view-details',
  RELATIONSHIP_REMOVED: 'assets:view-details',
} as const satisfies Record<AssetEvent['type'], WorkspacePermission>;

/** Without the names of technical fields. That something was changed stays visible. */
export function visibleFields(
  fields: readonly UpdatedField[],
  permissions: readonly WorkspacePermission[],
): { fields: UpdatedField[]; hasHiddenFields: boolean } {
  const visible = fields.filter((field) => permissions.includes(ASSET_FIELD_PERMISSIONS[field]));
  return { fields: visible, hasHiddenFields: visible.length < fields.length };
}
