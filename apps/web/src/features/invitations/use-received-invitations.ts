import type { WorkspaceResponse } from '@nodewatch/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/api-error';
import { useAuthSession, useIsEmailVerified } from '@/lib/auth/use-auth';
import { useAction } from '@/lib/use-action';
import {
  addWorkspace,
  ONLINE,
  receivedKey,
  useUserId,
  workspaceKeys,
} from '@/lib/workspaces/workspace-cache';
import { receivedApi } from './invitation-api';

const hasCode = (error: unknown, code: string) => error instanceof ApiError && error.code === code;

export const needsConfirmation = (error: unknown): boolean =>
  hasCode(error, 'EMAIL_CONFIRMATION_REQUIRED');

/**
 * The open invitations of the user. The API answers only for verified addresses, and limits how
 * often it can be asked, so several components share one answer for a while.
 */
export function useReceivedInvitations() {
  const session = useAuthSession();
  const userId = useUserId();
  const isVerified = useIsEmailVerified();
  return useQuery({
    queryKey: receivedKey(userId),
    queryFn: ({ signal }) => receivedApi.list(session.api, { signal }),
    enabled: isVerified === true && userId !== '',
    staleTime: 60_000,
    // The link that confirms the address opens in another tab.
    refetchOnWindowFocus: ({ state }) =>
      needsConfirmation(state.error) || state.data?.some((one) => one.confirmationRequired)
        ? 'always'
        : true,
    ...ONLINE,
  });
}

export type Answer = { kind: 'accepted'; workspace: WorkspaceResponse } | { kind: 'declined' };

interface Answering {
  /**
   * Hands over the token of the link, if the user came through it. It is read at the last moment
   * and kept nowhere.
   */
  readToken?: () => string | undefined;
  /** Runs also when the page has changed meanwhile, for example because of the new workspace. */
  onAnswered: (answer: Answer) => void;
}

/** Accepts or declines, only after a click. Asking again after a lost answer is safe. */
export function useAnswerInvitation({ readToken, onAnswered }: Answering) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useAction(async (kind: 'accept' | 'decline', id: string): Promise<Answer> => {
    const token = readToken?.();
    const body = token === undefined ? {} : { token };
    try {
      let answer: Answer = { kind: 'declined' };
      if (kind === 'decline') await receivedApi.decline(session.api, id, body);
      else {
        const workspace = await receivedApi.accept(session.api, id, body);
        addWorkspace(queryClient, userId, workspace);
        void queryClient.invalidateQueries({ queryKey: workspaceKeys.list(userId) });
        answer = { kind: 'accepted', workspace };
      }
      onAnswered(answer);
      return answer;
    } finally {
      // After a failure too, because somebody else may have closed the invitation.
      void queryClient.invalidateQueries({ queryKey: receivedKey(userId) });
    }
  });
}
