import type {
  ChangePasswordRequest,
  EmailRequest,
  RegisterRequest,
  ResetPasswordRequest,
  SessionResponse,
  UpdateProfileRequest,
  VerifyEmailRequest,
} from '@nodewatch/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/api-error';
import { authApi } from '@/lib/auth/auth-api';
import { authKeys, useAuth, useAuthSession } from '@/lib/auth/use-auth';
import type { AuthSession } from '@/lib/auth/auth-session';
import { withKnownOutcome } from '@/lib/outcome';
import { useAction } from '@/lib/use-action';
import { useSeriousAction } from '@/lib/use-serious-action';
import { useSingleMutation } from '@/lib/use-single-mutation';
import { peopleOf, receivedKey, useUserId } from '@/lib/workspaces/workspace-cache';

export function useSignIn() {
  return useAction(useAuthSession().signIn);
}

/** After a failure the user is still signed in, so show the error. */
export function useSignOut() {
  return useAction(useAuthSession().signOut);
}

/**
 * When the answer gets lost, the profile shows whether the session still exists. The rejection
 * of the API ends it here as well.
 */
export function useSignOutEverywhere() {
  const session = useAuthSession();
  return useAction(() =>
    withKnownOutcome(session.signOutEverywhere, () => findEndedSession(session)),
  );
}

/** Rejects with a `SessionEndedError` if all sessions have ended. Otherwise nothing changed. */
async function findEndedSession(session: AuthSession): Promise<undefined> {
  await authApi.getCurrentUser(session.api);
  return undefined;
}

/** Does not sign in. The answer is the same when the address is already registered. */
export function useRegister() {
  const { publicApi } = useAuthSession();
  return useAction((data: RegisterRequest) => authApi.register(publicApi, data));
}

/** Works with and without a signed-in user, who may be a different one. */
export function useVerifyEmail() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  return useAction(async (data: VerifyEmailRequest) => {
    try {
      return await authApi.verifyEmail(session.publicApi, data);
    } finally {
      // After a failure too, because an earlier attempt may have worked without an answer.
      const state = session.getState();
      if (state.status === 'authenticated') {
        void queryClient.invalidateQueries({ queryKey: authKeys.user(state.userId) });
        // They depend on when the address was confirmed.
        void queryClient.invalidateQueries({ queryKey: receivedKey(state.userId) });
      }
    }
  });
}

/** The answer does not say whether the address has an account. */
export function useResendVerification() {
  const { publicApi } = useAuthSession();
  return useAction((data: EmailRequest) => authApi.resendVerification(publicApi, data));
}

/** For the signed-in user, whose address is verified but was confirmed too long ago. */
export function useConfirmEmail() {
  const session = useAuthSession();
  return useAction(() => authApi.confirmEmail(session.api));
}

/** The answer does not say whether the address has an account. */
export function useForgotPassword() {
  const { publicApi } = useAuthSession();
  return useAction((data: EmailRequest) => authApi.forgotPassword(publicApi, data));
}

/**
 * Ends all sessions of the account, which may be the signed-in one. Returns who is still signed
 * in afterwards. That is another account, but only at this moment: the owner may sign in later.
 */
export function useResetPassword() {
  const session = useAuthSession();
  return useAction(async (data: ResetPasswordRequest) => {
    try {
      const response = await authApi.resetPassword(session.publicApi, data);
      await session.revalidate();
      const state = session.getState();
      // With a problem, nobody knows whether the session still exists.
      const isKept = state.status === 'authenticated' && !state.problem;
      return { ...response, otherUserId: isKept ? state.userId : undefined };
    } catch (error) {
      // An earlier attempt may have worked without an answer. After other failures, asking for
      // the session would fail too.
      if (error instanceof ApiError && error.code === 'INVALID_TOKEN') await session.revalidate();
      throw error;
    }
  });
}

/** Signs the user out everywhere, so the user signs in with the new password. */
export function useChangePassword() {
  const session = useAuthSession();
  return useSeriousAction({
    change: (_subject: undefined, body: ChangePasswordRequest) => session.changePassword(body),
    // A change would have ended this session.
    check: () => findEndedSession(session),
    onDone: () => {},
  });
}

/**
 * Changes the own name. It appears everywhere after the API has confirmed it. Requests that began
 * before are cancelled, because they could bring the old name back.
 */
export function useUpdateName() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useSingleMutation({
    networkMode: 'always',
    mutationFn: (name: UpdateProfileRequest) =>
      withKnownOutcome(
        () => authApi.updateCurrentUser(session.api, name),
        async () => {
          const user = await authApi.getCurrentUser(session.api);
          const isChanged = user.firstName === name.firstName && user.lastName === name.lastName;
          return isChanged ? user : undefined;
        },
      ),
    onSuccess: async (user) => {
      const key = authKeys.user(userId);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: key }),
        queryClient.cancelQueries(peopleOf(userId)),
      ]);
      queryClient.setQueryData(key, user);
      void queryClient.invalidateQueries(peopleOf(userId));
      session.announceAccountChange();
    },
  });
}

/**
 * Ends all sessions except this one. `known` are the others in the list that the user has seen.
 * When the answer gets lost, those that are left show whether it worked. Sessions that started
 * afterwards say nothing about it.
 */
export function useSignOutOthers(onDone: (count: number | undefined) => void) {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useSeriousAction({
    change: async (
      _known: readonly string[],
      _secrets: undefined,
    ): Promise<{ count: number | undefined }> => ({
      count: (await authApi.logoutOthers(session.api)).revokedSessions,
    }),
    check: async (known) => {
      const left = await authApi.listSessions(session.api);
      return left.some(({ id }) => known.includes(id)) ? undefined : { count: undefined };
    },
    onDone: async ({ count }) => {
      const key = authKeys.sessions(userId);
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<SessionResponse[]>(key, (list) =>
        list?.filter(({ isCurrent }) => isCurrent),
      );
      void queryClient.invalidateQueries({ queryKey: key });
      session.announceAccountChange();
      onDone(count);
    },
    onFailed: () => void queryClient.invalidateQueries({ queryKey: authKeys.sessions(userId) }),
  });
}

/** The active sessions of the signed-in user. */
export function useSessions() {
  const session = useAuthSession();
  const auth = useAuth();
  const userId = auth.status === 'authenticated' ? auth.userId : undefined;
  return useQuery({
    queryKey: authKeys.sessions(userId ?? ''),
    queryFn: ({ signal }) => authApi.listSessions(session.api, { signal }),
    enabled: userId !== undefined,
    // Somebody who looks for a foreign session must not see an old list.
    staleTime: 0,
  });
}

/** Revoking the current session signs the user out. */
export function useRevokeSession() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useAction(async (id: string) => {
    try {
      await withKnownOutcome<true>(
        async () => {
          await session.revokeSession(id);
          return true;
        },
        async () => {
          const left = await authApi.listSessions(session.api);
          return left.some((other) => other.id === id) ? undefined : true;
        },
      );
    } catch (error) {
      // It is over, which is what the user wanted.
      if (!(error instanceof ApiError && error.code === 'SESSION_NOT_FOUND')) throw error;
    } finally {
      // After SESSION_NOT_FOUND too, because the list is then out of date.
      if (userId) void queryClient.invalidateQueries({ queryKey: authKeys.sessions(userId) });
      session.announceAccountChange();
    }
  });
}
