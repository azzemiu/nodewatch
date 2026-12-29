import type {
  InvitableRole,
  MemberListResponse,
  MemberResponse,
  UnassignedWork,
  WorkspaceResponse,
} from '@nodewatch/shared';
import {
  type InfiniteData,
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ApiError } from '@/lib/api/api-error';
import { useAuthSession } from '@/lib/auth/use-auth';
import { withKnownOutcome } from '@/lib/outcome';
import { useSeriousAction } from '@/lib/use-serious-action';
import { useSingleMutation } from '@/lib/use-single-mutation';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { useWorkspaceExit } from '@/lib/workspaces/use-workspace-exit';
import { workspaceApi } from '@/lib/workspaces/workspace-api';
import {
  checkAccess,
  FRESH_MS,
  isWorkspaceMissing,
  isWrongPassword,
  ONLINE,
  replaceWorkspace,
  useUserId,
  workspaceKeys,
} from '@/lib/workspaces/workspace-cache';
import { memberApi, type MemberFilter } from './member-api';

const LIST = 'members';
const ONE = 'member';

export const isMemberMissing = (error: unknown): boolean =>
  error instanceof ApiError && error.code === 'MEMBER_NOT_FOUND';

/** What was loaded with addresses is never shown without the permission to see them. */
const scopeOf = (may: ReturnType<typeof useCurrentWorkspace>['may']) =>
  may('members:view-emails') ? 'with-addresses' : 'names';

/** The members that match, page by page. A new filter cancels the request of the one before. */
export function useMembers({ search, role }: MemberFilter) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { workspace, may } = useCurrentWorkspace();
  const scope = scopeOf(may);
  const listKey = workspaceKeys.one(userId, workspace.id, LIST, scope);
  const query = useInfiniteQuery({
    queryKey: [...listKey, role ?? '', search ?? ''],
    queryFn: async ({ pageParam, signal }) => {
      try {
        const filter = { search: search || undefined, role, cursor: pageParam };
        return await memberApi.list(session.api, workspace.id, filter, { signal });
      } catch (error) {
        checkAccess(queryClient, userId, workspace.id, error);
        throw error;
      }
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ nextCursor }) => nextCursor ?? undefined,
    staleTime: FRESH_MS,
    // The rows stay while a search runs, but never those of another scope.
    placeholderData: (data, before) =>
      before?.queryKey[4] === scope ? keepPreviousData(data) : undefined,
    ...ONLINE,
  });
  // Somebody who was renamed between two requests can be on both pages.
  const byId = new Map(
    query.data?.pages.flatMap(({ items }) => items).map((member) => [member.userId, member]),
  );
  return { ...query, members: query.data && [...byId.values()] };
}

/** One member with the latest role. `known` shows at once what the list already contains. */
export function useMember(memberId: string | undefined, known: MemberResponse | undefined) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { workspace, may } = useCurrentWorkspace();
  const scope = scopeOf(may);
  return useQuery({
    queryKey: workspaceKeys.one(userId, workspace.id, ONE, scope, memberId ?? ''),
    queryFn: async ({ signal }) => {
      try {
        return await memberApi.get(session.api, workspace.id, memberId ?? '', { signal });
      } catch (error) {
        checkAccess(queryClient, userId, workspace.id, error);
        // The list still shows somebody who is gone.
        if (isMemberMissing(error)) void refreshLists(queryClient, userId, workspace.id);
        throw error;
      }
    },
    enabled: memberId !== undefined,
    placeholderData: known,
    staleTime: FRESH_MS,
    refetchOnWindowFocus: ({ state }) => (isMemberMissing(state.error) ? false : 'always'),
    ...ONLINE,
  });
}

const refreshLists = (queryClient: QueryClient, userId: string, workspaceId: string) =>
  queryClient.invalidateQueries({ queryKey: workspaceKeys.one(userId, workspaceId, LIST) });

/** Corrects all loaded lists with what the API has confirmed. They are loaded again anyway. */
function correctLists(
  queryClient: QueryClient,
  userId: string,
  workspaceId: string,
  change: (items: MemberResponse[]) => MemberResponse[],
): void {
  queryClient.setQueriesData<InfiniteData<MemberListResponse>>(
    { queryKey: workspaceKeys.one(userId, workspaceId, LIST) },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({ ...page, items: change(page.items) })),
      },
  );
}

/** What changes of members have in common. Nothing is shown before the API has confirmed it. */
function useMemberChange<Variables, Result>({
  change,
  onSuccess,
}: {
  change: (variables: Variables) => Promise<Result>;
  onSuccess: (result: Result, variables: Variables) => void;
}) {
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { workspace } = useCurrentWorkspace();
  return useSingleMutation({
    networkMode: 'always',
    mutationFn: change,
    onSuccess,
    onError: (error) => checkAccess(queryClient, userId, workspace.id, error),
    // Also after a failure, because the list was then out of date.
    onSettled: () => {
      void refreshLists(queryClient, userId, workspace.id);
      void queryClient.invalidateQueries({
        queryKey: workspaceKeys.one(userId, workspace.id, ONE),
      });
      // Open invitations of somebody who may not invite any more are revoked.
      void queryClient.invalidateQueries({
        queryKey: workspaceKeys.one(userId, workspace.id, 'invitations'),
      });
    },
  });
}

interface RoleChange {
  member: MemberResponse;
  /** Undefined when the answer was lost and only the new role is known. */
  work: UnassignedWork | undefined;
}

export function useChangeRole() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  return useMemberChange({
    change: ({ memberId, role }: { memberId: string; role: InvitableRole }): Promise<RoleChange> =>
      withKnownOutcome<RoleChange>(
        async () => {
          const { unassignedTasks, assetsWithoutOwner, ...member } = await memberApi.changeRole(
            session.api,
            id,
            memberId,
            { role },
          );
          return { member, work: { unassignedTasks, assetsWithoutOwner } };
        },
        async () => {
          const member = await memberApi.get(session.api, id, memberId);
          return member.role === role ? { member, work: undefined } : undefined;
        },
      ),
    onSuccess: ({ member }) => {
      correctLists(queryClient, userId, id, (items) =>
        items.map((entry) => (entry.userId === member.userId ? member : entry)),
      );
    },
  });
}

/** Resolves to the work that has nobody now, or to null when only the removal is known. */
export function useRemoveMember() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  return useMemberChange({
    change: (memberId: string): Promise<UnassignedWork | null> =>
      withKnownOutcome<UnassignedWork | null>(
        () => memberApi.remove(session.api, id, memberId),
        async () => {
          try {
            await memberApi.get(session.api, id, memberId);
            return undefined;
          } catch (error) {
            if (isMemberMissing(error)) return null;
            throw error;
          }
        },
      ),
    onSuccess: (_work, memberId) => {
      correctLists(queryClient, userId, id, (items) =>
        items.filter((entry) => entry.userId !== memberId),
      );
    },
  });
}

/** `onLeft` leads away from the workspace, whose data is removed together with the page. */
export function useLeaveWorkspace(onLeft: () => Promise<void> | void) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  const exit = useWorkspaceExit(id);
  return useSingleMutation({
    networkMode: 'always',
    mutationFn: () =>
      withKnownOutcome<true>(
        async () => {
          await memberApi.leave(session.api, id);
          return true;
        },
        async () => {
          try {
            await workspaceApi.get(session.api, id);
            return undefined;
          } catch (error) {
            if (isWorkspaceMissing(error)) return true;
            throw error;
          }
        },
      ),
    onError: (error) => checkAccess(queryClient, userId, id, error),
    onSuccess: () => exit(onLeft),
  });
}

/** Who owns the workspace. Everybody in it may know the name. */
export function useOwner({ isNeeded }: { isNeeded: boolean }) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  return useQuery({
    queryKey: workspaceKeys.one(userId, id, 'owner'),
    queryFn: async ({ signal }) => {
      try {
        const filter = { role: 'OWNER', limit: 1 } as const;
        const { items } = await memberApi.list(session.api, id, filter, { signal });
        const [owner] = items;
        // Only the name, so that this needs no attention when the role of the user changes.
        return owner ? { firstName: owner.firstName, lastName: owner.lastName } : null;
      } catch (error) {
        checkAccess(queryClient, userId, id, error);
        throw error;
      }
    },
    enabled: isNeeded,
    ...ONLINE,
  });
}

/** Makes another member the owner. The user becomes an admin and cannot take it back. */
export function useTransferOwnership(
  onTransferred: (member: MemberResponse, workspace: WorkspaceResponse) => void,
) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const { id } = useCurrentWorkspace().workspace;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: workspaceKeys.one(userId, id) });
  };
  return useSeriousAction({
    change: (
      member: MemberResponse,
      confirmation: { workspaceName: string; currentPassword: string },
    ) => workspaceApi.transfer(session.api, id, { userId: member.userId, ...confirmation }),
    check: async (member) => {
      const [workspace, { role }] = await Promise.all([
        workspaceApi.get(session.api, id),
        memberApi.get(session.api, id, member.userId),
      ]);
      return role === 'OWNER' ? workspace : undefined;
    },
    onDone: async (workspace, member) => {
      await replaceWorkspace(queryClient, userId, workspace);
      refresh();
      onTransferred(member, workspace);
    },
    onFailed: (error) => {
      // The name, the role or the member may have changed. A wrong password says nothing new.
      if (!isWrongPassword(error)) refresh();
    },
  });
}
