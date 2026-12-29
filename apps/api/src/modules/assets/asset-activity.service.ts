import { Injectable } from '@nestjs/common';
import {
  ASSET_EVENT_PERMISSIONS,
  type AssetEvent,
  permissionsOf,
  visibleFields,
} from '@nodewatch/domain';
import type {
  AssetActivityChange,
  AssetActivityResponse,
  LocationReference,
  PastPerson,
  WorkspacePermission,
} from '@nodewatch/shared';
import { isUUID } from 'class-validator';
import { decodeCursor, encodeCursor, isTimestamp } from '../../common/pagination.js';
import { parseUuid } from '../../common/validation/uuid.js';
import { DatabaseService } from '../../database/database.service.js';
import type { WorkspaceAccess } from '../workspaces/access/workspace-access.service.js';
import type { AssetActivityQueryDto } from './asset-query.dto.js';
import { assetNotFound } from './errors.js';

/** Those of relationships follow with the endpoints that write them. */
type ReadableEvent = Exclude<AssetEvent, { type: 'RELATIONSHIP_ADDED' | 'RELATIONSHIP_REMOVED' }>;

const READABLE = Object.keys(ASSET_EVENT_PERMISSIONS).filter(
  (type) => !type.startsWith('RELATIONSHIP_'),
) as ReadableEvent['type'][];

type Position = [assetId: string, createdAt: string, id: string];

interface Names {
  person: (userId: string) => PastPerson;
  location: (id: string | null) => LocationReference | null;
}

/** Names every field, so that metadata never reaches an answer by itself. */
function describe(
  event: ReadableEvent,
  permissions: readonly WorkspacePermission[],
  { person, location }: Names,
): AssetActivityChange {
  const personOrNobody = (userId: string | null) => (userId === null ? null : person(userId));
  switch (event.type) {
    case 'ASSET_CREATED':
      return { type: event.type, assetType: event.metadata.assetType };
    case 'ASSET_UPDATED': {
      const { fields, hasHiddenFields } = visibleFields(event.metadata.fields, permissions);
      return { type: event.type, fields, hasHiddenFields };
    }
    case 'ASSET_RESPONSIBLE_CHANGED':
      return {
        type: event.type,
        previous: personOrNobody(event.metadata.previousId),
        responsible: personOrNobody(event.metadata.responsibleId),
        reason: event.metadata.reason,
      };
    case 'ASSET_STATUS_CHANGED':
      return {
        type: event.type,
        previous: event.metadata.previous,
        status: event.metadata.status,
      };
    case 'ASSET_CRITICALITY_CHANGED':
      return {
        type: event.type,
        previous: event.metadata.previous,
        criticality: event.metadata.criticality,
      };
    case 'ASSET_LOCATION_CHANGED':
      return {
        type: event.type,
        previous: location(event.metadata.previousId),
        location: location(event.metadata.locationId),
      };
    case 'ASSET_ARCHIVED':
    case 'ASSET_RESTORED':
      return { type: event.type };
  }
}

/** The history of one asset, as far as the reader may see it. */
@Injectable()
export class AssetActivityService {
  constructor(private readonly database: DatabaseService) {}

  /** The newest first. Nothing can change or delete an entry, so pages never overlap. */
  async list(
    { workspaceId, role }: WorkspaceAccess,
    id: string,
    { limit, cursor }: AssetActivityQueryDto,
  ): Promise<AssetActivityResponse<Date>> {
    const db = this.database.client;
    const assetId = parseUuid(id);
    if (!assetId) throw assetNotFound();
    const where = { workspaceId_id: { workspaceId, id: assetId } };
    if (!(await db.asset.findUnique({ where, select: { id: true } }))) throw assetNotFound();

    const [, createdAt, lastId] = cursor
      ? decodeCursor<Position>(
          cursor,
          ([asset, time, event, ...rest]) =>
            asset === assetId && isTimestamp(time) && isUUID(event) && rest.length === 0,
        )
      : [];
    const permissions = permissionsOf(role);
    // Hidden events are left out here, so that a page has no gaps that would give them away.
    const types = READABLE.filter((type) => permissions.includes(ASSET_EVENT_PERMISSIONS[type]));
    const rows = await db.workspaceEvent.findMany({
      where: {
        workspaceId,
        targetType: 'ASSET',
        targetId: assetId,
        type: { in: types },
        ...(createdAt !== undefined && {
          OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: lastId } }],
        }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: { id: true, type: true, actorId: true, metadata: true, createdAt: true },
    });
    const page = rows.slice(0, limit);
    // Only `WorkspaceEventsService` writes events, with exactly these types.
    const events = page.map(({ type, metadata }) => ({ type, metadata }) as ReadableEvent);
    const names = await this.namesFor(
      workspaceId,
      page.map(({ actorId }) => actorId),
      events,
    );
    const last = rows.length > limit ? page.at(-1) : undefined;
    return {
      items: events.map((event, index) => {
        const { id, actorId, createdAt: occurredAt } = page[index] as (typeof page)[number];
        return {
          id,
          actor: names.person(actorId),
          occurredAt,
          change: describe(event, permissions, names),
        };
      }),
      nextCursor: last ? encodeCursor([assetId, last.createdAt.toISOString(), last.id]) : null,
    };
  }

  /** One query for all people of a page and one for all locations, if there are any. */
  private async namesFor(
    workspaceId: string,
    actorIds: string[],
    events: ReadableEvent[],
  ): Promise<Names> {
    const people = new Set(actorIds);
    const places = new Set<string>();
    const add = (ids: Set<string>, ...values: (string | null)[]) =>
      values.forEach((value) => value !== null && ids.add(value));
    for (const { type, metadata } of events) {
      if (type === 'ASSET_RESPONSIBLE_CHANGED') {
        add(people, metadata.previousId, metadata.responsibleId);
      }
      if (type === 'ASSET_LOCATION_CHANGED') add(places, metadata.previousId, metadata.locationId);
    }
    const db = this.database.client;
    const members =
      people.size > 0
        ? await db.membership.findMany({
            where: { workspaceId, userId: { in: [...people] } },
            select: { userId: true, user: { select: { firstName: true, lastName: true } } },
          })
        : [];
    const locations =
      places.size > 0
        ? await db.location.findMany({
            where: { workspaceId, id: { in: [...places] } },
            select: { id: true, name: true },
          })
        : [];
    return {
      person: (userId) => {
        const member = members.find((candidate) => candidate.userId === userId);
        if (!member) return { isMember: false };
        const { firstName, lastName } = member.user;
        return { isMember: true, userId, firstName, lastName };
      },
      location: (id) => {
        const found = locations.find((candidate) => candidate.id === id);
        return found ? { id: found.id, name: found.name } : null;
      },
    };
  }
}
