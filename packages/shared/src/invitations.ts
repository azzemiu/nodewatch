import type { WorkspaceRole } from './workspaces.js';

/** Contracts of invitations to workspaces. */

/** An owner is appointed only by a transfer. */
export type InvitableRole = Exclude<WorkspaceRole, 'OWNER'>;

/** Only a pending invitation can be answered. An expired one can be sent again. */
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED';

/**
 * What is known about the latest email.
 *
 * - `PENDING`: not sent yet. The API tries for up to an hour.
 * - `SENDING`: the API talks to the mail server.
 * - `SENT`: the mail server has accepted it, which does not prove that it arrived.
 * - `FAILED`: not sent. The API does not try again.
 * - `UNKNOWN`: interrupted. It may have arrived, so the API does not repeat it.
 */
export type InvitationDelivery = 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';

export interface CreateInvitationRequest {
  email: string;
  role: InvitableRole;
}

/** For the people who manage a workspace. Never contains the link. */
export interface InvitationResponse<Timestamp = string> {
  id: string;
  email: string;
  role: WorkspaceRole;
  status: InvitationStatus;
  delivery: InvitationDelivery;
  /** Who sent the latest email. */
  invitedBy: { userId: string; firstName: string; lastName: string };
  createdAt: Timestamp;
  lastSentAt: Timestamp;
  /** The invitation cannot be sent again before this time. */
  resendAvailableAt: Timestamp;
  expiresAt: Timestamp;
}

export interface InvitationListResponse<Timestamp = string> {
  items: InvitationResponse<Timestamp>[];
  /** Send it as `cursor` to get the next page. Null on the last page. */
  nextCursor: string | null;
}

/** What an invited person sees with and without the link. */
interface InvitationOffer<Timestamp> {
  id: string;
  workspaceName: string;
  role: WorkspaceRole;
  invitedBy: { firstName: string; lastName: string };
  expiresAt: Timestamp;
}

/** For the signed-in person with the invited address. */
export interface ReceivedInvitationResponse<Timestamp = string> extends InvitationOffer<Timestamp> {
  /**
   * Whether accepting needs `POST /auth/confirm-email` or the link first. True for the role Admin,
   * until the address was confirmed after the latest email of the invitation.
   */
  confirmationRequired: boolean;
}

export interface InvitationPreviewRequest {
  /** From the link in the email. Never store or log it. */
  token: string;
}

/** The address tells people with several accounts which one they need. */
export interface InvitationPreviewResponse<Timestamp = string> extends InvitationOffer<Timestamp> {
  email: string;
}

export interface AnswerInvitationRequest {
  /**
   * From the link in the email, if the person used it. It proves that they can read the mailbox
   * now. Without it, their address must have been confirmed recently.
   */
  token?: string;
}
