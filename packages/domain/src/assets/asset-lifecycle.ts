import type { AssetCriticality, AssetEnvironment, AssetStatus } from '@nodewatch/shared';

/** The labels of the values, in the order in which they are offered. */
export const ASSET_STATUSES = {
  ACTIVE: 'Active',
  MAINTENANCE: 'In maintenance',
  INACTIVE: 'Inactive',
  RETIRED: 'Retired',
} as const satisfies Record<AssetStatus, string>;

export const ASSET_CRITICALITIES = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
} as const satisfies Record<AssetCriticality, string>;

export const ASSET_ENVIRONMENTS = {
  PRODUCTION: 'Production',
  STAGING: 'Staging',
  DEVELOPMENT: 'Development',
  TESTING: 'Testing',
  OTHER: 'Other',
} as const satisfies Record<AssetEnvironment, string>;

/** What a new asset gets when nobody says something else. The database has the same defaults. */
export const ASSET_DEFAULTS = {
  status: 'ACTIVE',
  criticality: 'MEDIUM',
  environment: null,
} as const;

interface Archivable {
  archivedAt: Date | null;
}

/**
 * Whether people may change an asset, relate it to others or give it to somebody. An archived one is
 * a record of the past and has to be restored first.
 *
 * This is a rule for requests of people about the asset, and not for the row. The system still takes
 * an archived asset from somebody who leaves the workspace or becomes a Viewer: the membership could
 * not end otherwise, and restoring would give work to somebody who must not have it. That change
 * also adds 1 to the version and writes an event. Do not call this function there.
 *
 * There is no rule about the order of statuses: every one can follow every other one, because people
 * correct mistakes and a retired server sometimes returns.
 */
export const isEditable = ({ archivedAt }: Archivable): boolean => archivedAt === null;

/**
 * Archiving changes nothing else, so restoring needs no memory. Both have no effect when the asset is
 * already in that state, and then create no event.
 */
export function archiveChange(asset: Archivable, archive: boolean, now: Date): Archivable | null {
  if (archive === (asset.archivedAt !== null)) return null;
  return { archivedAt: archive ? now : null };
}
