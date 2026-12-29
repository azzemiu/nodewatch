import type { AssetType, RelationshipDirection, RelationshipType } from '@nodewatch/shared';
import { categoryOf } from './asset-types.js';

export interface RelationshipDefinition {
  /** Seen from the source. */
  label: string;
  /** Seen from the target. */
  reverseLabel: string;
  isDirected: boolean;
  /** Whether assets may lead back to themselves through others. The database refuses the rest. */
  allowsCycles: boolean;
}

export const RELATIONSHIP_TYPES = {
  DEPENDS_ON: {
    label: 'Depends on',
    reverseLabel: 'Needed by',
    isDirected: true,
    allowsCycles: true,
  },
  RUNS_ON: { label: 'Runs on', reverseLabel: 'Hosts', isDirected: true, allowsCycles: false },
  PART_OF: { label: 'Part of', reverseLabel: 'Contains', isDirected: true, allowsCycles: false },
  CONNECTED_TO: {
    label: 'Connected to',
    reverseLabel: 'Connected to',
    isDirected: false,
    allowsCycles: true,
  },
} as const satisfies Record<RelationshipType, RelationshipDefinition>;

/** Whether two types can be related in this way. A website cannot host a server. */
export function canRelate(type: RelationshipType, source: AssetType, target: AssetType): boolean {
  switch (type) {
    case 'RUNS_ON':
      return categoryOf(source) !== 'HARDWARE' && categoryOf(target) !== 'SERVICE';
    case 'CONNECTED_TO':
      return categoryOf(source) !== 'SERVICE' && categoryOf(target) !== 'SERVICE';
    case 'DEPENDS_ON':
    case 'PART_OF':
      return true;
  }
}

export interface RelationshipEnds {
  sourceId: string;
  targetId: string;
}

/**
 * How a relationship is stored that somebody adds on the page of an asset. Without a direction, the
 * smaller ID is the source, so that both directions are the same row. Returns null for an asset and
 * itself.
 */
export function relationshipEnds(
  type: RelationshipType,
  direction: RelationshipDirection,
  assetId: string,
  otherId: string,
): RelationshipEnds | null {
  // Upper case is the same ID, and PostgreSQL compares them like lowercase texts.
  const [asset, other] = [assetId.toLowerCase(), otherId.toLowerCase()];
  if (asset === other) return null;
  const isSource = RELATIONSHIP_TYPES[type].isDirected ? direction === 'OUTGOING' : asset < other;
  return isSource ? { sourceId: asset, targetId: other } : { sourceId: other, targetId: asset };
}
