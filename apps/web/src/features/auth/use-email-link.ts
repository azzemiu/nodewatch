import { useLayoutEffect } from 'react';
import { ApiError } from '@/lib/api/api-error';
import { forgetLinkToken, readLinkToken } from '@/lib/link-token';
import { useAcceptedAt, useKeepAcceptance } from './use-acceptance';
import type { useAction } from '@/lib/use-action';

/** `invalid` stands for unknown, used, replaced and expired links. The API does not say more. */
export type LinkStatus = 'ready' | 'pending' | 'done' | 'invalid' | 'missing';

/** Another attempt with this link would get the same answer. */
const isRejected = (error: unknown) =>
  error instanceof ApiError &&
  (error.code === 'INVALID_TOKEN' ||
    // The other entries can be corrected.
    (error.code === 'VALIDATION_ERROR' &&
      error.fieldErrors.every(({ field }) => field === 'token')));

/** The state of a page that an email links to, from the action that uses the token up. */
export function useEmailLink(
  path: string,
  {
    isPending,
    error,
    data,
    settledAt,
  }: Pick<ReturnType<typeof useAction>, 'isPending' | 'error' | 'data' | 'settledAt'>,
) {
  const isDone = data !== undefined;
  // After a reload, the page would otherwise ask for the link that has just worked.
  const wasDone = useAcceptedAt() !== undefined;
  useKeepAcceptance(isDone ? settledAt : undefined);
  const isInvalid = isRejected(error);
  const isFinal = isDone || isInvalid;
  // Before the result is visible, so that the token never outlives its use.
  useLayoutEffect(() => {
    if (isFinal) forgetLinkToken();
  }, [isFinal]);

  let status: LinkStatus;
  if (isPending) status = 'pending';
  else if (isDone) status = 'done';
  else if (isInvalid) status = 'invalid';
  else if (readLinkToken(path) !== undefined) status = 'ready';
  else status = wasDone ? 'done' : 'missing';

  /** Hands the token to a request. Do not keep it. */
  const withToken = (send: (token: string) => void) => {
    const token = readLinkToken(path);
    if (token !== undefined) send(token);
  };
  return { status, withToken };
}
