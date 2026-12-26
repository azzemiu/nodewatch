import { type RenderedEmail, renderEmail } from './layout.js';

export function passwordChanged(options: {
  firstName: string;
  url: string;
  changedAt: Date;
}): RenderedEmail {
  return renderEmail({
    template: 'password-changed',
    subject: 'Your Nodewatch password was changed',
    preview: 'All devices have been signed out.',
    heading: 'Your password was changed',
    firstName: options.firstName,
    paragraphs: [
      `The password of your Nodewatch account was changed on ${options.changedAt.toUTCString()}. All devices have been signed out. Sign in again with the new password.`,
      'If this was you, there is nothing else to do.',
    ],
    action: { label: 'This was not me', url: options.url },
    securityNotice:
      'If you did not change your password, someone else may have access to your account. Use the button to request a new password now, and check who can read your email.',
  });
}
