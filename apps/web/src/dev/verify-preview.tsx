import { useEffect, useRef, useState } from 'react';
import { VerifyEmail, type VerifyEmailProps } from '@/features/auth/verify-email';
import { ApiError } from '@/lib/api/api-error';
import { failure, type InventedAnswer, restart, useInventedResend } from './preview-parts';

interface VerifyState {
  label: string;
  status: VerifyEmailProps['status'];
  error?: unknown;
  account?: VerifyEmailProps['account'];
  resend?: InventedAnswer;
}

const OFFLINE = new ApiError('network', 'network');

/** The keys are the values of `?state=`. */
export const VERIFY_STATES: Record<string, VerifyState> = {
  verify: { label: 'Ready, try it', status: 'ready' },
  'verify-loading': { label: 'Loading', status: 'pending' },
  'verify-done': { label: 'Verified', status: 'done' },
  'verify-done-signed-in': {
    label: 'Verified, signed in',
    status: 'done',
    account: { email: 'sam@example.com', isVerified: true },
  },
  'verify-done-other': {
    label: 'Verified, signed in with another account',
    status: 'done',
    account: { email: 'robin@example.com', isVerified: false },
  },
  // One state, because the API gives the same answer.
  'verify-invalid': { label: 'Invalid, expired or used link', status: 'invalid' },
  'verify-missing': { label: 'Missing token', status: 'missing' },
  'verify-offline': { label: 'No connection', status: 'ready', error: OFFLINE },
  'verify-unavailable': {
    label: 'Service unavailable',
    status: 'ready',
    error: failure(503, 'DATABASE_UNAVAILABLE'),
  },
  'verify-unexpected': {
    label: 'Unexpected error',
    status: 'ready',
    error: failure(500, 'INTERNAL_SERVER_ERROR'),
  },
  'verify-blocked': {
    label: 'Too many attempts',
    status: 'ready',
    error: failure(429, 'RATE_LIMITED', 720),
  },
  resend: { label: 'New link, ready', status: 'invalid' },
  'resend-loading': { label: 'New link, loading', status: 'invalid', resend: { isPending: true } },
  'resend-accepted': {
    label: 'New link, accepted',
    status: 'invalid',
    resend: { isAccepted: true },
  },
  'resend-waiting': {
    label: 'New link, pause',
    status: 'invalid',
    resend: { isAccepted: true, waitSeconds: 60 },
  },
  'resend-offline': {
    label: 'New link, no connection',
    status: 'invalid',
    resend: { error: OFFLINE },
  },
  'resend-blocked': {
    label: 'New link, too many attempts',
    status: 'invalid',
    resend: { error: failure(429, 'RATE_LIMITED', 720) },
  },
};

/** The page behind the link of the email. Verifying always succeeds here. */
export function VerifyPreview({ state }: { state: VerifyState }) {
  const { account } = state;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [answer, setAnswer] = useState<Pick<VerifyEmailProps, 'status' | 'error'>>(() => ({
    status: state.status,
    error: restart(state.error),
  }));
  const resend = useInventedResend(state.resend);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <VerifyEmail
      {...answer}
      onVerify={() => {
        setAnswer({ status: 'pending' });
        timer.current = setTimeout(() => setAnswer({ status: 'done' }), 1200);
      }}
      resend={resend}
      isSignedIn={account !== undefined}
      account={account}
      signInPath="?state=try"
      appPath="?state=verify-done-signed-in"
    />
  );
}
