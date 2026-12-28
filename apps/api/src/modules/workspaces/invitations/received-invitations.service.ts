import { Injectable, Logger } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import {
  canManageRole,
  invitationStatus,
  isRecentConfirmation,
  needsFreshConfirmation,
} from '@nodewatch/domain';
import type { WorkspaceRole } from '@nodewatch/shared';
import { digest } from '../../../common/security/token.js';
import { parseUuid } from '../../../common/validation/uuid.js';
import { AppConfig, type InvitationConfig } from '../../../config/app-config.js';
import { DatabaseService } from '../../../database/database.service.js';
import { invalidEmailToken } from '../../auth/errors.js';
import { WorkspaceAccessService } from '../access/workspace-access.service.js';
import {
  alreadyMember,
  emailConfirmationRequired,
  invitationClosed,
  invitationNotFound,
  memberLimitReached,
  wrongAccount,
} from '../errors.js';
import type { WorkspaceDto } from '../workspace.dto.js';
import { WorkspaceEventsService } from '../workspace-events.service.js';
import { describeWorkspace } from '../workspaces.service.js';
import type { InvitationPreviewDto, ReceivedInvitationDto } from './invitation.dto.js';

const PREVIEW = {
  id: true,
  role: true,
  expiresAt: true,
  workspace: { select: { name: true } },
  invitedBy: { select: { firstName: true, lastName: true } },
} as const;
const TIMES = { expiresAt: true, acceptedAt: true, declinedAt: true, revokedAt: true } as const;

type Offer = Omit<ReceivedInvitationDto, 'confirmationRequired'>;
type PreviewRow = Pick<Offer, 'id' | 'role' | 'expiresAt' | 'invitedBy'> & {
  workspace: { name: string };
};

function describe(row: PreviewRow): Offer {
  const { id, role, expiresAt, workspace, invitedBy } = row;
  const { firstName, lastName } = invitedBy;
  return {
    id,
    workspaceName: workspace.name,
    role,
    invitedBy: { firstName, lastName },
    expiresAt,
  };
}

/** An invitation that is locked, with everything that an answer depends on. */
interface LockedInvitation {
  workspace: { id: string; name: string; createdAt: Date; updatedAt: Date };
  id: string;
  role: WorkspaceRole;
  status: ReturnType<typeof invitationStatus>;
  invitedById: string;
  /** When the latest email was requested. */
  issuedAt: Date;
  /** The latest proof of the address. Undefined when the link was used, which is a better one. */
  confirmedAt: Date | undefined;
}

/**
 * Invitations from the side of the invited person. An invitation belongs to an address, so only
 * the account with this verified address can answer it. The link alone gives nobody access.
 */
@Injectable()
export class ReceivedInvitationsService {
  private readonly logger = new Logger(ReceivedInvitationsService.name);
  private readonly settings: InvitationConfig;

  constructor(
    private readonly database: DatabaseService,
    private readonly access: WorkspaceAccessService,
    private readonly events: WorkspaceEventsService,
    { invitations }: AppConfig,
  ) {
    this.settings = invitations;
  }

  /** What the holder of a link may know before signing in. Changes nothing. */
  async preview(token: string): Promise<InvitationPreviewDto> {
    const found = await this.database.client.workspaceInvitation.findFirst({
      where: { tokenDigest: digest(token), workspace: { deletedAt: null } },
      select: { ...PREVIEW, ...TIMES, email: true },
    });
    if (!found) throw invalidEmailToken();
    const status = invitationStatus(found, new Date());
    if (status !== 'PENDING') throw invitationClosed(status);
    return { ...describe(found), email: found.email };
  }

  /** Pending invitations for the address of the user. The limits per address keep them few. */
  async list(userId: string): Promise<ReceivedInvitationDto[]> {
    const { email, confirmedAt } = await this.requireAddress(userId, undefined);
    const rows = await this.database.client.workspaceInvitation.findMany({
      where: {
        email,
        acceptedAt: null,
        declinedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        workspace: { deletedAt: null, memberships: { none: { userId } } },
      },
      select: { ...PREVIEW, lastSentAt: true },
      orderBy: [{ expiresAt: 'desc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      ...describe(row),
      confirmationRequired: needsFreshConfirmation(
        { role: row.role, issuedAt: row.lastSentAt },
        confirmedAt,
      ),
    }));
  }

  /**
   * Adds the user to the workspace. Asking again after a lost answer gives the same result, as
   * long as the membership exists. An invitation never brings back somebody who was removed.
   */
  async accept(userId: string, invitationId: string, token?: string): Promise<WorkspaceDto> {
    const { workspace, role, isNew } = await this.answer(
      userId,
      invitationId,
      token,
      async (invitation, tx) => {
        const { workspace, id, role, status, invitedById, issuedAt, confirmedAt } = invitation;
        const workspaceId = workspace.id;
        const membership = await tx.membership.findUnique({
          where: { workspaceId_userId: { workspaceId, userId } },
          select: { role: true },
        });
        if (status === 'ACCEPTED' && membership) {
          return { workspace, role: membership.role, isNew: false };
        }
        if (status !== 'PENDING') throw invitationClosed(status);
        if (membership) throw alreadyMember();
        if (confirmedAt && needsFreshConfirmation({ role, issuedAt }, confirmedAt)) {
          throw emailConfirmationRequired();
        }
        // Changes of members revoke such invitations already. This does not rely on it.
        const inviter = await tx.membership.findUnique({
          where: { workspaceId_userId: { workspaceId, userId: invitedById } },
          select: { role: true },
        });
        if (!inviter || !canManageRole(inviter.role, role)) throw invitationClosed('REVOKED');
        // The invitation has taken its place already, so pending ones do not count. This matters
        // only after somebody has lowered the limit.
        const { maxWorkspacePeople } = this.settings;
        const members = await tx.membership.count({ where: { workspaceId } });
        if (members >= maxWorkspacePeople) throw memberLimitReached(maxWorkspacePeople);

        await tx.membership.create({ data: { workspaceId, userId, role } });
        await this.close(workspaceId, id, 'acceptedAt', tx);
        const event = { workspaceId, actorId: userId };
        await this.events.record(
          [
            { ...event, type: 'INVITATION_ACCEPTED', invitationId: id, metadata: { role } },
            {
              ...event,
              type: 'MEMBER_JOINED',
              memberId: userId,
              metadata: { role, invitationId: id },
            },
          ],
          tx,
        );
        return { workspace, role, isNew: true };
      },
    );
    if (isNew) {
      this.logger.log('Invitation accepted', { workspaceId: workspace.id, userId, invitationId });
    }
    return describeWorkspace(workspace, role);
  }

  /** Declining again changes nothing. The workspace can send a new invitation later. */
  async decline(userId: string, invitationId: string, token?: string): Promise<void> {
    await this.answer(userId, invitationId, token, async ({ workspace, id, role, status }, tx) => {
      if (status === 'DECLINED') return;
      if (status !== 'PENDING') throw invitationClosed(status);
      await this.close(workspace.id, id, 'declinedAt', tx);
      await this.events.record(
        {
          type: 'INVITATION_DECLINED',
          workspaceId: workspace.id,
          actorId: userId,
          invitationId: id,
          metadata: { role },
        },
        tx,
      );
    });
  }

  /**
   * Checks that the user may answer the invitation, and runs the answer with the workspace
   * locked, like all other changes of its members and invitations.
   */
  private async answer<Result>(
    userId: string,
    id: string,
    token: string | undefined,
    work: (invitation: LockedInvitation, tx: DatabaseTransaction) => Promise<Result>,
  ): Promise<Result> {
    const invitationId = parseUuid(id);
    if (!invitationId) throw invitationNotFound();
    const { email, confirmedAt } = await this.requireAddress(userId, token);
    const tokenDigest = token === undefined ? undefined : digest(token);
    // Before the lock, so that strangers cannot make others wait.
    const found = await this.database.client.workspaceInvitation.findFirst({
      where: {
        id: invitationId,
        // Both have an index, unlike the ID without the workspace.
        OR: [{ email }, ...(tokenDigest ? [{ tokenDigest }] : [])],
        workspace: { deletedAt: null },
      },
      select: { workspaceId: true, email: true },
    });
    if (!found) throw invitationNotFound();
    // Found by the link alone, so its holder may know that the invitation exists.
    if (found.email !== email) throw wrongAccount();
    const { workspaceId } = found;

    return this.database.transaction(async (tx) => {
      const workspace = await this.access.lockForInvited(workspaceId, tx);
      const invitation =
        workspace &&
        (await tx.workspaceInvitation.findUnique({
          where: { workspaceId_id: { workspaceId, id: invitationId } },
          select: { ...TIMES, role: true, invitedById: true, lastSentAt: true, tokenDigest: true },
        }));
      if (!workspace || !invitation) throw invitationNotFound();
      if (tokenDigest !== undefined && tokenDigest !== invitation.tokenDigest) {
        throw invalidEmailToken();
      }
      const { role, invitedById, lastSentAt: issuedAt } = invitation;
      const status = invitationStatus(invitation, new Date());
      return work(
        {
          workspace,
          id: invitationId,
          role,
          status,
          invitedById,
          issuedAt,
          confirmedAt: tokenDigest === undefined ? confirmedAt : undefined,
        },
        tx,
      );
    });
  }

  private async close(
    workspaceId: string,
    id: string,
    outcome: 'acceptedAt' | 'declinedAt',
    tx: DatabaseTransaction,
  ): Promise<void> {
    await tx.workspaceInvitation.update({
      where: { workspaceId_id: { workspaceId, id } },
      data: { [outcome]: new Date() },
      select: { id: true },
    });
  }

  /**
   * Returns the address of the user. The endpoints require a verified one. Without a link, the
   * latest proof must also be recent, because somebody else may have the mailbox by now. A link
   * is such a proof itself, and is compared later.
   */
  private async requireAddress(
    userId: string,
    token: string | undefined,
  ): Promise<{ email: string; confirmedAt: Date }> {
    const { email, emailVerifiedAt, emailConfirmedAt } =
      await this.database.client.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true, emailVerifiedAt: true, emailConfirmedAt: true },
      });
    // Never empty behind the guard. An unverified address counts as confirmed very long ago.
    const confirmedAt = emailConfirmedAt ?? emailVerifiedAt ?? new Date(0);
    const { confirmationMaxAgeDays } = this.settings;
    if (
      token === undefined &&
      !isRecentConfirmation(confirmedAt, confirmationMaxAgeDays, new Date())
    ) {
      throw emailConfirmationRequired();
    }
    return { email, confirmedAt };
  }
}
