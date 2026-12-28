import type { InvitationStatus, WorkspaceRole } from '@nodewatch/shared';
import { canManageRole } from './member-rules.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface InvitationTimes {
  expiresAt: Date;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  revokedAt: Date | null;
}

/** Not stored, so that it cannot contradict the times and nothing has to run at the expiry. */
export function invitationStatus(times: InvitationTimes, now: Date): InvitationStatus {
  if (times.acceptedAt) return 'ACCEPTED';
  if (times.declinedAt) return 'DECLINED';
  if (times.revokedAt) return 'REVOKED';
  return times.expiresAt <= now ? 'EXPIRED' : 'PENDING';
}

/** The roles that somebody can no longer offer. Undefined stands for a person who has left. */
export function rolesNotOfferedBy(inviter: WorkspaceRole | undefined): WorkspaceRole[] {
  const roles: WorkspaceRole[] = ['ADMIN', 'MEMBER', 'VIEWER'];
  return roles.filter((role) => !inviter || !canManageRole(inviter, role));
}

/**
 * Whether the proof that an address belongs to an account is recent enough to see and accept its
 * invitations without their link. Mailboxes can get a new owner, for example in a company.
 */
export function isRecentConfirmation(confirmedAt: Date, maxAgeDays: number, now: Date): boolean {
  return now.getTime() - confirmedAt.getTime() < maxAgeDays * DAY_MS;
}

/**
 * Whether an older proof is enough to accept without the link, if it is recent at all. Admins can
 * do much harm, so their address must have been confirmed after the latest email was issued.
 */
export function needsFreshConfirmation(
  { role, issuedAt }: { role: WorkspaceRole; issuedAt: Date },
  confirmedAt: Date,
): boolean {
  return role === 'ADMIN' && confirmedAt <= issuedAt;
}
