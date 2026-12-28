import { HttpStatus } from '@nestjs/common';
import { RECOVERY_PERIOD_DAYS } from '@nodewatch/domain';
import type { InvitationStatus } from '@nodewatch/shared';
import { ApiException } from '../../common/errors/api-exception.js';

/** The same answer for unknown, deleted and foreign workspaces. */
export function workspaceNotFound(): ApiException {
  return new ApiException(
    HttpStatus.NOT_FOUND,
    'WORKSPACE_NOT_FOUND',
    'This workspace does not exist, or you have no access to it',
  );
}

export function permissionDenied(): ApiException {
  return new ApiException(
    HttpStatus.FORBIDDEN,
    'PERMISSION_DENIED',
    'Your role in this workspace does not allow this',
  );
}

/** The same answer for unknown accounts and for those that are not in this workspace. */
export function memberNotFound(): ApiException {
  return new ApiException(
    HttpStatus.NOT_FOUND,
    'MEMBER_NOT_FOUND',
    'This person is not a member of the workspace',
  );
}

export function ownMembership(message: string): ApiException {
  return new ApiException(HttpStatus.CONFLICT, 'OWN_MEMBERSHIP', message);
}

export function ownerCannotLeave(): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    'OWNER_CANNOT_LEAVE',
    'Transfer the ownership to another member before you leave',
  );
}

export function ownerIsOnlyMember(): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    'OWNER_IS_ONLY_MEMBER',
    'You are the only member. Delete the workspace instead of leaving it',
  );
}

export function memberNotVerified(): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    'MEMBER_NOT_VERIFIED',
    'This member has to verify their email address before they can own the workspace',
  );
}

export function confirmationMismatch(): ApiException {
  return new ApiException(
    HttpStatus.BAD_REQUEST,
    'CONFIRMATION_MISMATCH',
    'The name does not match the name of the workspace',
  );
}

export function recoveryPeriodOver(): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    'RECOVERY_PERIOD_OVER',
    `This workspace was deleted more than ${RECOVERY_PERIOD_DAYS} days ago and can no longer be restored`,
  );
}

/** The same answer for unknown invitations and for those of other people or workspaces. */
export function invitationNotFound(): ApiException {
  return new ApiException(
    HttpStatus.NOT_FOUND,
    'INVITATION_NOT_FOUND',
    'This invitation does not exist',
  );
}

const CLOSED_INVITATIONS: Record<Exclude<InvitationStatus, 'PENDING'>, string> = {
  ACCEPTED: 'This invitation has already been accepted',
  DECLINED: 'This invitation has been declined',
  REVOKED: 'This invitation has been revoked',
  EXPIRED: 'This invitation has expired. It can be sent again',
};

/** `INVITATION_ACCEPTED`, `INVITATION_DECLINED`, `INVITATION_REVOKED` or `INVITATION_EXPIRED`. */
export function invitationClosed(status: Exclude<InvitationStatus, 'PENDING'>): ApiException {
  return new ApiException(HttpStatus.CONFLICT, `INVITATION_${status}`, CLOSED_INVITATIONS[status]);
}

export function invitationPending(): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    'INVITATION_PENDING',
    'This address already has a pending invitation. Send it again or revoke it',
  );
}

export function alreadyMember(): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    'ALREADY_MEMBER',
    'This person is already a member of the workspace',
  );
}

export function memberLimitReached(limit: number): ApiException {
  return new ApiException(
    HttpStatus.CONFLICT,
    'MEMBER_LIMIT_REACHED',
    `A workspace can have ${limit} members and pending invitations`,
  );
}

export function invitationRecentlySent(retryAfterSeconds: number): ApiException {
  return new ApiException(
    HttpStatus.TOO_MANY_REQUESTS,
    'INVITATION_RECENTLY_SENT',
    'This address received an invitation a moment ago. Wait before you send another one',
    undefined,
    retryAfterSeconds,
  );
}

/** Only about the own workspace. Never use it when invitations of others played a part. */
export function recipientLimitReached(): ApiException {
  return new ApiException(
    HttpStatus.TOO_MANY_REQUESTS,
    'INVITATION_RECIPIENT_LIMIT',
    'This workspace sent too many invitations to this address. Try again tomorrow',
  );
}

/** Only for people who have the link, and so know the invited address already. */
export function wrongAccount(): ApiException {
  return new ApiException(
    HttpStatus.FORBIDDEN,
    'WRONG_ACCOUNT',
    'This invitation is for another email address. Sign in with that account',
  );
}

export function emailConfirmationRequired(): ApiException {
  return new ApiException(
    HttpStatus.FORBIDDEN,
    'EMAIL_CONFIRMATION_REQUIRED',
    'Confirm your email address again, or use the link in the invitation email',
  );
}
