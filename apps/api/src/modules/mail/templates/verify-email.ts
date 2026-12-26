import { formatDuration, type RenderedEmail, renderEmail } from './layout.js';

export function verifyEmail(options: {
  firstName: string;
  url: string;
  ttlSeconds: number;
}): RenderedEmail {
  return renderEmail({
    template: 'verify-email',
    subject: 'Verify your email address for Nodewatch',
    preview: 'Confirm that this address belongs to you.',
    heading: 'Verify your email address',
    firstName: options.firstName,
    paragraphs: [
      'A Nodewatch account was created with this email address. Verify the address to confirm that it belongs to you.',
      `The link expires in ${formatDuration(options.ttlSeconds)} and works once. Only the most recent link is valid.`,
    ],
    action: { label: 'Verify email address', url: options.url },
    securityNotice:
      'If you did not create this account, do not use the link. The address then stays unverified. Nodewatch never asks for your password by email.',
  });
}
