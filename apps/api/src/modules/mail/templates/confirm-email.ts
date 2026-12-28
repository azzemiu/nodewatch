import { formatDuration, type RenderedEmail, renderEmail } from './layout.js';

/** For addresses that were verified before. The link and the page are those of the verification. */
export function confirmEmail(options: {
  firstName: string;
  url: string;
  ttlSeconds: number;
}): RenderedEmail {
  return renderEmail({
    template: 'confirm-email',
    subject: 'Confirm your email address for Nodewatch',
    preview: 'Confirm that you still use this address.',
    heading: 'Confirm your email address',
    firstName: options.firstName,
    paragraphs: [
      'You asked to confirm the email address of your Nodewatch account again. This shows that you still have access to it.',
      `The link expires in ${formatDuration(options.ttlSeconds)} and works once. Only the most recent link is valid.`,
    ],
    action: { label: 'Confirm email address', url: options.url },
    securityNotice:
      'If you did not ask for this, ignore this message. Nothing changes in your account. Nodewatch never asks for your password by email.',
  });
}
