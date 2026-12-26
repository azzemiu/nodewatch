import type {
  EmailRequest,
  RegisterRequest,
  ResetPasswordRequest,
  VerifyEmailRequest,
} from '@nodewatch/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/lib/auth/auth-api';
import { authKeys, useAuth, useAuthSession } from '@/lib/auth/use-auth';
import { useAction } from './use-action';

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
  const { publicApi } = useAuthSession();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const userId = auth.status === 'authenticated' ? auth.userId : undefined;
  return useAction(async (data: VerifyEmailRequest) => {
    const response = await authApi.verifyEmail(publicApi, data);
    if (userId) void queryClient.invalidateQueries({ queryKey: authKeys.user(userId) });
    return response;
  });
}

/** The answer does not say whether the address has an account. */
export function useResendVerification() {
  const { publicApi } = useAuthSession();
  return useAction((data: EmailRequest) => authApi.resendVerification(publicApi, data));
}

/** The answer does not say whether the address has an account. */
export function useForgotPassword() {
  const { publicApi } = useAuthSession();
  return useAction((data: EmailRequest) => authApi.forgotPassword(publicApi, data));
}

/** Ends all sessions of the account, which may be the signed-in one. */
export function useResetPassword() {
  const session = useAuthSession();
  return useAction(async (data: ResetPasswordRequest) => {
    const response = await authApi.resetPassword(session.publicApi, data);
    await session.revalidate();
    return response;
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
