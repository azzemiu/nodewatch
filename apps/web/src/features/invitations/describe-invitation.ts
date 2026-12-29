import type { InvitationDelivery, InvitationStatus } from '@nodewatch/shared';

/** Whether the invitation can still be answered. */
export const STATUS_NAMES: Record<InvitationStatus, string> = {
  PENDING: 'Open',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
};

interface DeliveryText {
  label: string;
  /** What it means for the person who invited. */
  text?: string;
  /** Somebody has to look at it. */
  isProblem?: boolean;
}

/** What is known about the email. It never proves that somebody has received it. */
export const DELIVERIES: Record<InvitationDelivery, DeliveryText> = {
  PENDING: { label: 'Email waits to be sent' },
  SENDING: { label: 'Email is being sent' },
  SENT: { label: 'Email handed to the mail server' },
  FAILED: {
    label: 'Email not sent',
    text: 'Check the address, then send it again.',
    isProblem: true,
  },
  UNKNOWN: {
    label: 'Email not confirmed',
    text: 'It may have arrived. Ask before you send it again, because that replaces the link.',
    isProblem: true,
  },
};
