import type { InvitationPreviewResponse } from '@nodewatch/shared';
import { useCallback, useEffect, useLayoutEffect } from 'react';
import { ApiError } from '@/lib/api/api-error';
import { useAuthSession } from '@/lib/auth/use-auth';
import { forgetLinkToken, readLinkToken } from '@/lib/link-token';
import { useAction } from '@/lib/use-action';
import { receivedApi } from './invitation-api';

export const INVITE_PATH = '/invite';

/** Another attempt with this link would get the same answer. */
const CLOSED = [
  'INVALID_TOKEN',
  'VALIDATION_ERROR',
  'INVITATION_ACCEPTED',
  'INVITATION_DECLINED',
  'INVITATION_REVOKED',
  'INVITATION_EXPIRED',
];

/** Why the link cannot be used any more, or undefined while it can. */
export const readClosing = (error: unknown): string | undefined =>
  error instanceof ApiError && CLOSED.includes(error.code ?? '') ? error.code : undefined;

export type InvitationLink =
  | { status: 'loading' }
  | { status: 'ready'; invitation: InvitationPreviewResponse }
  | { status: 'failed'; error: unknown; retry: () => void }
  /** The code of the API, such as `INVITATION_REVOKED`. */
  | { status: 'closed'; reason: string }
  /** Opened without the link, reloaded, or somebody has signed out. */
  | { status: 'missing' };

const readToken = () => readLinkToken(INVITE_PATH);

/** What the link in the address leads to. Looking changes nothing. */
export function useInvitationLink() {
  const { publicApi } = useAuthSession();
  const preview = useAction((token: string) => receivedApi.preview(publicApi, { token }));
  const { run } = preview;
  const load = () => {
    const token = readToken();
    if (token !== undefined) void run(token);
  };
  useEffect(() => {
    load();
    // Once. The link cannot change without a new page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reason = readClosing(preview.error);
  useLayoutEffect(() => {
    if (reason) forgetLinkToken(INVITE_PATH);
  }, [reason]);

  let link: InvitationLink;
  if (reason) link = { status: 'closed', reason };
  // Signing out forgets the token, and then nothing of the invitation may stay visible.
  else if (readToken() === undefined) link = { status: 'missing' };
  else if (preview.data) link = { status: 'ready', invitation: preview.data };
  else if (preview.error !== undefined && !preview.isPending)
    link = { status: 'failed', error: preview.error, retry: load };
  else link = { status: 'loading' };
  const forget = useCallback(() => forgetLinkToken(INVITE_PATH), []);
  return { link, readToken, forget };
}
