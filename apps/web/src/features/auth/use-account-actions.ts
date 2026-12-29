import type {
  EmailRequest,
  RegisterRequest,
  ResetPasswordRequest,
  VerifyEmailRequest,
} from '@nodewatch/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/api-error';
import { authApi } from '@/lib/auth/auth-api';
import { authKeys, useAuth, useAuthSession } from '@/lib/auth/use-auth';
import { useAction } from '@/lib/use-action';
import { receivedKey } from '@/lib/workspaces/workspace-cache';

export function useSignIn() {
  return useAction(useAuthSession().signIn);
}

/** After a failure the user is still signed in, so show the error. */
export function useSignOut() {
  return useAction(useAuthSession().signOut);
}

export function useSignOutEverywhere() {
  return useAction(useAuthSession().signOutEverywhere);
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
  return useAction(useAuthSession().changePassword);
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
  });
}

/** Revoking the current session signs the user out. */
export function useRevokeSession() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const userId = auth.status === 'authenticated' ? auth.userId : undefined;
  return useAction(async (id: string) => {
    try {
      await session.revokeSession(id);
    } finally {
      // After SESSION_NOT_FOUND too, because the list is then out of date.
      if (userId) void queryClient.invalidateQueries({ queryKey: authKeys.sessions(userId) });
    }
  });
}
