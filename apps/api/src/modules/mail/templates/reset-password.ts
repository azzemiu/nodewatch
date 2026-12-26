import { formatDuration, type RenderedEmail, renderEmail } from './layout.js';

export function resetPassword(options: {
  firstName: string;
  url: string;
  ttlSeconds: number;
}): RenderedEmail {
  return renderEmail({
    template: 'reset-password',
    subject: 'Reset your Nodewatch password',
    preview: 'Choose a new password for your account.',
    heading: 'Reset your password',
    firstName: options.firstName,
    paragraphs: [
      'Someone asked to reset the password of your Nodewatch account. Use the button to choose a new one. All devices will then be signed out.',
      `The link expires in ${formatDuration(options.ttlSeconds)} and works once. Only the most recent link is valid.`,
    ],
    action: { label: 'Reset password', url: options.url },
    securityNotice:
      'If you did not ask for this, ignore this message. Your password stays the same. Do not forward this message, because the link gives access to your account.',
  });
}
