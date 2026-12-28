import type { WorkspaceRole } from '@nodewatch/shared';
import { type RenderedEmail, renderEmail } from './layout.js';

const ROLES: Record<Exclude<WorkspaceRole, 'OWNER'>, { title: string; description: string }> = {
  ADMIN: {
    title: 'an Admin',
    description: 'Admins manage assets, monitoring and the people in the workspace.',
  },
  MEMBER: {
    title: 'a Member',
    description: 'Members respond to incidents and work on tasks.',
  },
  VIEWER: {
    title: 'a Viewer',
    description: 'Viewers can see everything in the workspace, but not change it.',
  },
};

const EXPIRY = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'UTC',
});

/** Strangers choose their own names. Anything that is not clearly a name is left out. */
function displayName({ firstName, lastName }: { firstName: string; lastName: string }): string {
  const name = `${firstName} ${lastName}`.trim();
  const isPlainName =
    name.length <= 80 && name.split(/ +/).every((word) => /^\p{L}[\p{L}\p{M}'’-]*\.?$/u.test(word));
  return isPlainName ? name : 'A member of the workspace';
}

/**
 * Email clients turn "evil.example" into a link. An invisible space after each separator keeps
 * the name of a workspace readable and prevents that.
 */
function withoutLinks(name: string): string {
  return name.replace(/([.:/@\\])(?=\S)/gu, '$1\u200b');
}

export function workspaceInvitation(options: {
  inviter: { firstName: string; lastName: string };
  workspaceName: string;
  role: Exclude<WorkspaceRole, 'OWNER'>;
  email: string;
  url: string;
  expiresAt: Date;
}): RenderedEmail {
  const { title, description } = ROLES[options.role];
  return renderEmail({
    template: 'workspace-invitation',
    // Without the names, so that nobody can write the subject of a message to a stranger.
    subject: 'You are invited to a Nodewatch workspace',
    preview: 'Accept the invitation to join the workspace.',
    heading: 'You are invited to a workspace',
    paragraphs: [
      `${displayName(options.inviter)} invited you to join the workspace “${withoutLinks(options.workspaceName)}” on Nodewatch as ${title}. ${description}`,
      `To accept, sign in or create an account with ${options.email}. You join the workspace only after you confirm it there.`,
      `The invitation expires on ${EXPIRY.format(options.expiresAt)} UTC. Only the most recent link is valid.`,
    ],
    action: { label: 'Accept invitation', url: options.url },
    securityNotice:
      'If you did not expect this invitation, ignore this message. Nothing happens unless you accept. Nodewatch never asks for your password by email.',
  });
}
