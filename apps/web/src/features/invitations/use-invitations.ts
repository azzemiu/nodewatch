import type {
  CreateInvitationRequest,
  InvitationListResponse,
  InvitationResponse,
  InvitationStatus,
} from '@nodewatch/shared';
import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useState } from 'react';
import { useAuthSession } from '@/lib/auth/use-auth';
import { withKnownOutcome } from '@/lib/outcome';
import { useSingleMutation } from '@/lib/use-single-mutation';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import {
  checkAccess,
  FRESH_MS,
  ONLINE,
  useUserId,
  workspaceKeys,
} from '@/lib/workspaces/workspace-cache';
import { createDeliveryWatch } from './delivery-watch';
import { invitationApi } from './invitation-api';

type Pages = InfiniteData<InvitationListResponse>;

const listKey = (userId: string, workspaceId: string) =>
  workspaceKeys.one(userId, workspaceId, 'invitations');
const entriesOf = (data: Pages | undefined): InvitationResponse[] =>
  data?.pages.flatMap(({ items }) => items) ?? [];

/** The invitations of the open workspace, the latest first. Only for those who manage members. */
export function useInvitations(status: InvitationStatus | undefined) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  const [nextLook] = useState(createDeliveryWatch);
  const query = useInfiniteQuery({
    queryKey: [...listKey(userId, id), status ?? ''],
    queryFn: async ({ pageParam, signal }) => {
      try {
        return await invitationApi.list(session.api, id, { status, cursor: pageParam }, { signal });
      } catch (error) {
        checkAccess(queryClient, userId, id, error);
        throw error;
      }
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ nextCursor }) => nextCursor ?? undefined,
    staleTime: FRESH_MS,
    // Pauses while the tab is hidden, and ends with the page.
    refetchInterval: ({ queryHash, state }) =>
      state.error ? false : nextLook(queryHash, entriesOf(state.data), state.dataUpdateCount),
    ...ONLINE,
  });
  return { ...query, invitations: query.data && entriesOf(query.data) };
}

const refresh = (queryClient: QueryClient, userId: string, workspaceId: string) =>
  queryClient.invalidateQueries({ queryKey: listKey(userId, workspaceId) });

/** What changes of invitations have in common. Nothing is shown before the API has confirmed it. */
function useInvitationChange<Variables, Result>(
  change: (variables: Variables) => Promise<Result>,
  onSuccess?: (result: Result) => void,
) {
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  return useSingleMutation({
    networkMode: 'always',
    mutationFn: change,
    ...(onSuccess && { onSuccess }),
    onError: (error) => checkAccess(queryClient, userId, id, error),
    // Also after a failure, because the list was then out of date.
    onSettled: () => void refresh(queryClient, userId, id),
  });
}

/** Creates an invitation. That says nothing about its email, which the list shows. */
export function useInvite() {
  const { api } = useAuthSession();
  const { id } = useCurrentWorkspace().workspace;
  return useInvitationChange((invitation: CreateInvitationRequest) =>
    withKnownOutcome(
      () => invitationApi.create(api, id, invitation),
      async () => {
        const { items } = await invitationApi.list(api, id, { status: 'PENDING' });
        // There is at most one open invitation for an address, and an earlier one would have
        // been a reason to reject this request.
        return items.find(
          ({ email, role }) => email === invitation.email.toLowerCase() && role === invitation.role,
        );
      },
    ),
  );
}

/** Replaces the link. The earlier one stops working at once. */
export function useResendInvitation() {
  const { api } = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  return useInvitationChange(
    (invitationId: string) => invitationApi.resend(api, id, invitationId),
    (invitation) => {
      queryClient.setQueriesData<Pages>(
        { queryKey: listKey(userId, id) },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((entry) => (entry.id === invitation.id ? invitation : entry)),
            })),
          },
      );
    },
  );
}

export function useRevokeInvitation() {
  const { api } = useAuthSession();
  const { id } = useCurrentWorkspace().workspace;
  return useInvitationChange((invitationId: string) => invitationApi.revoke(api, id, invitationId));
}
