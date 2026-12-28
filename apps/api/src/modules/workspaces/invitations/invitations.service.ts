import { Injectable } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import {
  canManageRole,
  invitationStatus,
  type InvitationTimes,
  rolesNotOfferedBy,
} from '@nodewatch/domain';
import type { InvitableRole, InvitationStatus, WorkspaceRole } from '@nodewatch/shared';
import { isISO8601, isUUID } from 'class-validator';
import { RateLimitedException } from '../../../common/errors/api-exception.js';
import { decodeCursor, encodeCursor } from '../../../common/pagination.js';
import { digest, generateToken } from '../../../common/security/token.js';
import { AppConfig, type InvitationConfig } from '../../../config/app-config.js';
import { DatabaseService } from '../../../database/database.service.js';
import {
  type WorkspaceAccess,
  WorkspaceAccessService,
  type WorkspaceReference,
} from '../access/workspace-access.service.js';
import {
  alreadyMember,
  invitationClosed,
  invitationNotFound,
  invitationPending,
  invitationRecentlySent,
  memberLimitReached,
  permissionDenied,
  recipientLimitReached,
} from '../errors.js';
import { type RevocationReason, WorkspaceEventsService } from '../workspace-events.service.js';
import type {
  CreateInvitationDto,
  InvitationDto,
  InvitationListDto,
  InvitationQueryDto,
} from './invitation.dto.js';
import { InvitationDeliveryService, type InvitationEmail } from './invitation-delivery.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN = { acceptedAt: null, declinedAt: null, revokedAt: null };
/** Never the digest, so that it cannot get into a response. */
const FIELDS = {
  id: true,
  email: true,
  role: true,
  delivery: true,
  createdAt: true,
  lastSentAt: true,
  expiresAt: true,
  acceptedAt: true,
  declinedAt: true,
  revokedAt: true,
  invitedBy: { select: { id: true, firstName: true, lastName: true } },
} as const;

interface InvitationRow extends InvitationTimes {
  id: string;
  email: string;
  role: WorkspaceRole;
  delivery: InvitationDto['delivery'];
  createdAt: Date;
  lastSentAt: Date;
  invitedBy: { id: string; firstName: string; lastName: string };
}

/** The condition for a status, which must agree with `invitationStatus`. */
function whereStatus(status: InvitationStatus, now: Date) {
  switch (status) {
    case 'ACCEPTED':
      return { acceptedAt: { not: null } };
    case 'DECLINED':
      return { declinedAt: { not: null } };
    case 'REVOKED':
      return { revokedAt: { not: null } };
    case 'PENDING':
      return { ...OPEN, expiresAt: { gt: now } };
    case 'EXPIRED':
      return { ...OPEN, expiresAt: { lte: now } };
  }
}

/** Invitations from the side of the workspace. `ReceivedInvitationsService` has the other side. */
@Injectable()
export class InvitationsService {
  private readonly settings: InvitationConfig;
  private readonly rateLimitWindow: number;

  constructor(
    private readonly database: DatabaseService,
    private readonly access: WorkspaceAccessService,
    private readonly events: WorkspaceEventsService,
    private readonly emails: InvitationDeliveryService,
    { invitations, auth }: AppConfig,
  ) {
    this.settings = invitations;
    this.rateLimitWindow = auth.rateLimits.windowSeconds;
  }

  /** The latest first. */
  async list(
    { workspaceId }: WorkspaceAccess,
    { status, limit, cursor }: InvitationQueryDto,
  ): Promise<InvitationListDto> {
    const now = new Date();
    const [createdAt, id] = cursor
      ? decodeCursor<[string, string]>(
          cursor,
          ([time, id, ...rest]) => isISO8601(time, { strict: true }) && isUUID(id) && !rest.length,
        )
      : [];
    const rows = await this.database.client.workspaceInvitation.findMany({
      where: {
        workspaceId,
        ...(status && whereStatus(status, now)),
        ...(createdAt && {
          OR: [
            { createdAt: { lt: new Date(createdAt) } },
            { createdAt: new Date(createdAt), id: { lt: id } },
          ],
        }),
      },
      select: FIELDS,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    const last = rows.length > limit ? items.at(-1) : undefined;
    return {
      items: items.map((row) => this.describe(row, now)),
      nextCursor: last ? encodeCursor([last.createdAt.toISOString(), last.id]) : null,
    };
  }

  /** The answer does not show whether the address has an account. */
  async create(
    workspace: WorkspaceReference,
    { email, role }: CreateInvitationDto,
  ): Promise<InvitationDto> {
    const { workspaceId, userId: actorId } = workspace;
    const { invitation, message } = await this.access.withLock(
      workspace,
      'members:manage',
      async (tx, access) => {
        if (!canManageRole(access.role, role)) throw permissionDenied();
        await this.checkRecipient(workspaceId, email, tx);
        const now = new Date();
        const open = await tx.workspaceInvitation.findFirst({
          where: { workspaceId, email, ...OPEN },
          select: { id: true, expiresAt: true },
        });
        if (open && open.expiresAt > now) throw invitationPending();
        // The index allows one open invitation. Its events stay, so nothing is forgotten.
        if (open) {
          await tx.workspaceInvitation.delete({
            where: { workspaceId_id: { workspaceId, id: open.id } },
            select: { id: true },
          });
        }
        await this.checkCapacity(workspaceId, now, tx);

        const { token, ...sending } = this.prepareSending(now);
        const invitation = await tx.workspaceInvitation.create({
          data: { workspaceId, email, role, invitedById: actorId, createdAt: now, ...sending },
          select: FIELDS,
        });
        await this.events.record(
          {
            type: 'INVITATION_CREATED',
            workspaceId,
            actorId,
            invitationId: invitation.id,
            metadata: { role },
          },
          tx,
        );
        return { invitation, message: this.compose(access, invitation, token) };
      },
    );
    this.emails.send(message);
    return this.describe(invitation, new Date());
  }

  /**
   * Sends a new link and starts a new period, also after the old one has ended. The actor becomes
   * the inviter, because they vouch for the person now.
   */
  async resend(workspace: WorkspaceReference, invitationId: string): Promise<InvitationDto> {
    const { workspaceId, userId: actorId } = workspace;
    const { invitation, message } = await this.access.withLock(
      workspace,
      'members:manage',
      async (tx, access) => {
        const { email, role, status } = await this.findManageable(access, invitationId, tx);
        if (status !== 'PENDING' && status !== 'EXPIRED') throw invitationClosed(status);
        await this.checkRecipient(workspaceId, email, tx);
        const now = new Date();
        if (status === 'EXPIRED') await this.checkCapacity(workspaceId, now, tx);

        const { token, ...sending } = this.prepareSending(now);
        const invitation = await tx.workspaceInvitation.update({
          where: { workspaceId_id: { workspaceId, id: invitationId } },
          data: { invitedById: actorId, ...sending },
          select: FIELDS,
        });
        await this.events.record(
          { type: 'INVITATION_RESENT', workspaceId, actorId, invitationId, metadata: { role } },
          tx,
        );
        return { invitation, message: this.compose(access, invitation, token) };
      },
    );
    this.emails.send(message);
    return this.describe(invitation, new Date());
  }

  async revoke(workspace: WorkspaceReference, invitationId: string): Promise<void> {
    const { workspaceId, userId: actorId } = workspace;
    await this.access.withLock(workspace, 'members:manage', async (tx, access) => {
      const { role, status } = await this.findManageable(access, invitationId, tx);
      if (status !== 'PENDING') throw invitationClosed(status);
      await this.close(workspaceId, actorId, [{ id: invitationId, role }], 'REQUESTED', tx);
    });
  }

  /**
   * Revokes what a member has sent and may no longer offer. Otherwise a removed admin could come
   * back with another address. Call it in the transaction that changes the role, which has locked
   * the workspace. Without a role, the member has left.
   */
  async revokeUnauthorized(
    change: { workspaceId: string; actorId: string; memberId: string; role?: WorkspaceRole },
    tx: DatabaseTransaction,
  ): Promise<void> {
    const { workspaceId, actorId, memberId, role } = change;
    const invitations = await tx.workspaceInvitation.findMany({
      where: {
        workspaceId,
        invitedById: memberId,
        role: { in: rolesNotOfferedBy(role) },
        // Also expired ones, because sending them again would renew them.
        ...OPEN,
      },
      select: { id: true, role: true },
    });
    await this.close(workspaceId, actorId, invitations, 'INVITER_LOST_PERMISSION', tx);
  }

  /**
   * Ends all invitations with the workspace. Call it in the transaction that deletes it. Also
   * expired ones, because sending them again after a recovery would renew them.
   */
  async revokeAll(
    { workspaceId, actorId }: { workspaceId: string; actorId: string },
    tx: DatabaseTransaction,
  ): Promise<void> {
    const invitations = await tx.workspaceInvitation.findMany({
      where: { workspaceId, ...OPEN },
      select: { id: true, role: true },
    });
    await this.close(workspaceId, actorId, invitations, 'WORKSPACE_DELETED', tx);
  }

  private async close(
    workspaceId: string,
    actorId: string,
    invitations: { id: string; role: WorkspaceRole }[],
    reason: RevocationReason,
    tx: DatabaseTransaction,
  ): Promise<void> {
    if (invitations.length === 0) return;
    await tx.workspaceInvitation.updateMany({
      where: { workspaceId, id: { in: invitations.map(({ id }) => id) } },
      data: { revokedAt: new Date() },
    });
    await this.events.record(
      invitations.map(({ id: invitationId, role }) => ({
        type: 'INVITATION_REVOKED' as const,
        workspaceId,
        actorId,
        invitationId,
        metadata: { role, reason },
      })),
      tx,
    );
  }

  /** @throws {ApiException} when it is not in this workspace, or the actor may not manage it. */
  private async findManageable(
    { workspaceId, role: actorRole }: WorkspaceAccess,
    id: string,
    tx: DatabaseTransaction,
  ): Promise<{ email: string; role: WorkspaceRole; status: InvitationStatus }> {
    const found = isUUID(id)
      ? await tx.workspaceInvitation.findUnique({
          where: { workspaceId_id: { workspaceId, id } },
          select: FIELDS,
        })
      : null;
    if (!found) throw invitationNotFound();
    if (!canManageRole(actorRole, found.role)) throw permissionDenied();
    const { email, role } = found;
    return { email, role, status: invitationStatus(found, new Date()) };
  }

  /**
   * Protects the recipient. The pause also applies after an invitation was revoked and created
   * again. The history counts the emails, so that neither a restart nor a second process of the
   * API resets the limit.
   */
  private async checkRecipient(
    workspaceId: string,
    email: string,
    tx: DatabaseTransaction,
  ): Promise<void> {
    const isMember = await tx.membership.findFirst({
      where: { workspaceId, user: { email } },
      select: { userId: true },
    });
    // Those who invite can see the addresses of members anyway.
    if (isMember) throw alreadyMember();

    const now = Date.now();
    const latest = await tx.workspaceInvitation.findFirst({
      where: { workspaceId, email },
      select: { lastSentAt: true },
      orderBy: { lastSentAt: 'desc' },
    });
    const availableAt = latest ? this.resendAvailableAt(latest.lastSentAt).getTime() : 0;
    if (availableAt > now) throw invitationRecentlySent(Math.ceil((availableAt - now) / 1000));

    // Other workspaces that invite this address wait until this transaction ends. Otherwise none
    // would count the others. Always after the lock of the workspace, so nobody waits in a circle.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`invitation:${email}`}, 0))`;
    const [sent] = await tx.$queryRaw<{ here: number; total: number }[]>`
      SELECT count(*) FILTER (WHERE i."workspaceId" = ${workspaceId}::uuid)::int AS here,
             count(*)::int AS total
      FROM "WorkspaceInvitation" i JOIN "WorkspaceEvent" e
        ON e."workspaceId" = i."workspaceId" AND e."targetId" = i.id
        AND e.type IN ('INVITATION_CREATED', 'INVITATION_RESENT')
      WHERE i.email = ${email} AND e."createdAt" > ${new Date(now - DAY_MS)}`;
    const { recipientLimit, recipientLimitPerWorkspace } = this.settings;
    if (!sent) throw new Error('A count without a group always returns a row');
    if (sent.here >= recipientLimitPerWorkspace) throw recipientLimitReached();
    // Looks like any other limit, so that it does not tell what other workspaces have sent.
    if (sent.total >= recipientLimit) throw new RateLimitedException(this.rateLimitWindow);
  }

  private async checkCapacity(
    workspaceId: string,
    now: Date,
    tx: DatabaseTransaction,
  ): Promise<void> {
    const members = await tx.membership.count({ where: { workspaceId } });
    const pending = await tx.workspaceInvitation.count({
      where: { workspaceId, ...whereStatus('PENDING', now) },
    });
    const { maxWorkspacePeople } = this.settings;
    if (members + pending >= maxWorkspacePeople) throw memberLimitReached(maxWorkspacePeople);
  }

  /** The digest replaces the old one, which makes earlier links invalid. */
  private prepareSending(now: Date) {
    const token = generateToken();
    return {
      token,
      tokenDigest: digest(token),
      lastSentAt: now,
      delivery: 'PENDING' as const,
      deliveryChangedAt: now,
      expiresAt: new Date(now.getTime() + this.settings.ttlDays * DAY_MS),
    };
  }

  private compose(
    { workspaceId, name: workspaceName }: WorkspaceAccess,
    { id: invitationId, email, role, expiresAt, invitedBy }: InvitationRow,
    token: string,
  ): InvitationEmail {
    return {
      workspaceId,
      invitationId,
      token,
      tokenDigest: digest(token),
      email,
      // The database never stores OWNER for an invitation.
      role: role as InvitableRole,
      workspaceName,
      inviter: invitedBy,
      expiresAt,
    };
  }

  private resendAvailableAt(lastSentAt: Date): Date {
    return new Date(lastSentAt.getTime() + this.settings.resendCooldownSeconds * 1000);
  }

  private describe(row: InvitationRow, now: Date): InvitationDto {
    const { id, email, role, delivery, createdAt, lastSentAt, expiresAt, invitedBy } = row;
    const { id: userId, firstName, lastName } = invitedBy;
    return {
      id,
      email,
      role,
      status: invitationStatus(row, now),
      delivery,
      invitedBy: { userId, firstName, lastName },
      createdAt,
      lastSentAt,
      resendAvailableAt: this.resendAvailableAt(lastSentAt),
      expiresAt,
    };
  }
}
