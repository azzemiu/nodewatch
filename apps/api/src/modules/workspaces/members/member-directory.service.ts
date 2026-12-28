import { Injectable } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import { hasPermission } from '@nodewatch/domain';
import { isUUID } from 'class-validator';
import { decodeCursor, encodeCursor } from '../../../common/pagination.js';
import { parseUuid } from '../../../common/validation/uuid.js';
import { DatabaseService } from '../../../database/database.service.js';
import type { WorkspaceAccess } from '../access/workspace-access.service.js';
import { memberNotFound } from '../errors.js';
import type { MemberDto, MemberListDto, MemberQueryDto } from './member.dto.js';

/** The names and the ID of the last member on a page. The reader has seen all of them. */
type Position = [firstName: string, lastName: string, userId: string];

const isPosition = (parts: string[]) => parts.length === 3 && isUUID(parts[2]);

/** Reads members. Email addresses that the reader may not see never leave the database. */
@Injectable()
export class MemberDirectoryService {
  constructor(private readonly database: DatabaseService) {}

  /** Members by name. A change between two pages neither repeats nor skips anybody else. */
  async list(
    access: WorkspaceAccess,
    { search = '', role, limit, cursor }: MemberQueryDto,
  ): Promise<MemberListDto> {
    const [firstName, lastName, userId] = cursor
      ? decodeCursor<Position>(cursor, isPosition)
      : [null, null, null];
    const { workspaceId, userId: readerId } = access;
    const seesEmails = hasPermission(access.role, 'members:view-emails');
    // One more than needed shows whether there is another page. The search for an address must
    // be limited like its display. Otherwise it would confirm guesses.
    const rows = await this.database.client.$queryRaw<MemberDto[]>`
      SELECT m."userId", u."firstName", u."lastName", m.role::text AS role,
             m."createdAt" AS "joinedAt",
             CASE WHEN ${seesEmails} OR u.id = ${readerId}::uuid THEN u.email END AS email
      FROM "Membership" m JOIN "User" u ON u.id = m."userId"
      WHERE m."workspaceId" = ${workspaceId}::uuid
        AND (${role ?? null}::text IS NULL OR m.role::text = ${role ?? null})
        AND (${search} = ''
          OR position(lower(${search}) IN lower(u."firstName" || ' ' || u."lastName")) > 0
          OR ((${seesEmails} OR u.id = ${readerId}::uuid)
            AND position(lower(${search}) IN u.email) > 0))
        AND (${userId}::uuid IS NULL
          OR (u."firstName", u."lastName", u.id) > (${firstName}, ${lastName}, ${userId}::uuid))
      ORDER BY u."firstName", u."lastName", u.id
      LIMIT ${limit + 1}`;
    const items = rows.slice(0, limit);
    const last = rows.length > limit ? items.at(-1) : undefined;
    return {
      items,
      nextCursor: last ? encodeCursor([last.firstName, last.lastName, last.userId]) : null,
    };
  }

  /** @throws {ApiException} when the person is not a member of this workspace. */
  async get(
    { workspaceId, userId: readerId, role: readerRole }: WorkspaceAccess,
    id: string,
    db: DatabaseTransaction = this.database.client,
  ): Promise<MemberDto> {
    const userId = parseUuid(id);
    if (!userId) throw memberNotFound();
    const seesEmail = userId === readerId || hasPermission(readerRole, 'members:view-emails');
    const found = await db.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: {
        role: true,
        createdAt: true,
        user: { select: { firstName: true, lastName: true, email: seesEmail } },
      },
    });
    if (!found) throw memberNotFound();
    const { firstName, lastName, email } = found.user;
    return {
      userId,
      firstName,
      lastName,
      email: seesEmail ? email : null,
      role: found.role,
      joinedAt: found.createdAt,
    };
  }
}
