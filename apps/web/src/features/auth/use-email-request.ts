import { EMAIL_PAUSE_SECONDS } from './account-rules';
import type { EmailRequestFormProps } from './email-request-form';
import { useConfirmEmail, useForgotPassword, useResendVerification } from './use-account-actions';

export type EmailRequestState = Pick<
  EmailRequestFormProps,
  'onSend' | 'isPending' | 'isAccepted' | 'error' | 'until'
>;

/**
 * Everything `EmailRequestForm` needs. `sentAt` is the time of an earlier message, for example
 * after the registration. The API silently ignores requests that follow too soon. It counts
 * verification and recovery separately, but with the same pause.
 */
function useEmailRequest(
  {
    run,
    isPending,
    error,
    data,
    settledAt,
  }: Omit<ReturnType<typeof useResendVerification>, 'run' | 'reset'> & {
    run: (request: { email: string }) => Promise<boolean>;
  },
  sentAt: number | undefined,
): EmailRequestState & { settledAt: number | undefined } {
  const isAccepted = data !== undefined;
  const last = isAccepted ? settledAt : sentAt;
  return {
    onSend: (email) => void run({ email }),
    isPending,
    isAccepted,
    error,
    settledAt,
    until: last === undefined ? undefined : last + EMAIL_PAUSE_SECONDS * 1000,
  };
}

export const useVerificationRequest = (sentAt?: number) =>
  useEmailRequest(useResendVerification(), sentAt);

export const useRecoveryRequest = (sentAt?: number) => useEmailRequest(useForgotPassword(), sentAt);

/** For the address of the signed-in user, whatever the form passes on. */
export function useConfirmationRequest() {
  const { run, ...action } = useConfirmEmail();
  return useEmailRequest({ ...action, run: () => run() }, undefined);
}
