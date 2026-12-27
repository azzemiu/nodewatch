import { useState } from 'react';
import { ForgotPasswordForm, RecoveryResult } from '@/features/auth/forgot-password';
import { ResetPassword, type ResetPasswordProps } from '@/features/auth/reset-password';
import { ApiError } from '@/lib/api/api-error';
import {
  failure,
  type FormState,
  type InventedAnswer,
  useFormState,
  useInventedResend,
} from './preview-parts';

type Page = 'forgot' | 'sent' | ResetPasswordProps['status'];

interface RecoveryState extends FormState {
  label: string;
  page: Page;
  /** Of the request for an email. */
  request?: InventedAnswer;
  /** Without the address, as after a reload. */
  isReloaded?: boolean;
  otherAccount?: string;
}

const PHRASE = 'invented words only';
const PASSWORDS = { password: PHRASE, confirmation: PHRASE };
const SAM = { email: 'sam@example.com' };
const OFFLINE = new ApiError('network', 'network');
const BLOCKED = { error: failure(429, 'RATE_LIMITED', 720) };

/** The keys are the values of `?state=`. Every form can be sent, and the answer is invented. */
export const RECOVERY_STATES: Record<string, RecoveryState> = {
  forgot: { label: 'Forgot password, try it', page: 'forgot' },
  'forgot-missing': { label: 'Missing address', page: 'forgot', isSent: true },
  'forgot-invalid': {
    label: 'Invalid address',
    page: 'forgot',
    entries: { email: 'sam@example' },
    isSent: true,
  },
  'forgot-loading': {
    label: 'Request, loading',
    page: 'forgot',
    entries: SAM,
    request: { isPending: true },
  },
  'forgot-offline': {
    label: 'Request, no connection',
    page: 'forgot',
    request: { error: OFFLINE },
  },
  'forgot-blocked': { label: 'Request, too many attempts', page: 'forgot', request: BLOCKED },
  'forgot-accepted': { label: 'Request accepted', page: 'sent' },
  'forgot-waiting': {
    label: 'Request accepted, pause',
    page: 'sent',
    request: { waitSeconds: 60 },
  },
  'forgot-resent': {
    label: 'Email requested again',
    page: 'sent',
    request: { isAccepted: true, waitSeconds: 60 },
  },
  'forgot-reloaded': {
    label: 'Request accepted, after a reload',
    page: 'sent',
    isReloaded: true,
  },
  reset: { label: 'New password, try it', page: 'ready' },
  'reset-partial': {
    label: 'New password, almost long enough',
    page: 'ready',
    entries: { password: PHRASE.slice(0, 11) },
    focus: 'password',
  },
  'reset-filled': { label: 'New password, filled in', page: 'ready', entries: PASSWORDS },
  'reset-short': {
    label: 'New password, too short',
    page: 'ready',
    entries: { password: 'short', confirmation: 'short' },
    isSent: true,
  },
  'reset-mismatch': {
    label: 'Passwords do not match',
    page: 'ready',
    entries: { ...PASSWORDS, confirmation: 'invented words' },
    isSent: true,
  },
  'reset-loading': {
    label: 'New password, loading',
    page: 'pending',
    entries: PASSWORDS,
    isPending: true,
  },
  'reset-offline': {
    label: 'New password, no connection',
    page: 'ready',
    entries: PASSWORDS,
    error: OFFLINE,
  },
  'reset-blocked': {
    label: 'New password, too many attempts',
    page: 'ready',
    entries: PASSWORDS,
    error: BLOCKED.error,
  },
  'reset-done': { label: 'Password updated', page: 'done' },
  'reset-done-other': {
    label: 'Password updated, signed in with another account',
    page: 'done',
    otherAccount: 'robin@example.com',
  },
  // One state, because the API gives the same answer.
  'reset-invalid': { label: 'Invalid, expired or used link', page: 'invalid' },
  'reset-missing': { label: 'Missing token', page: 'missing' },
};

/** Both parts of the recovery. The entries are ignored, and every request succeeds. */
export function RecoveryPreview({ state }: { state: RecoveryState }) {
  const [page, setPage] = useState(state.page);
  const { box, answer, send } = useFormState(state);
  const request = useInventedResend(state.request);
  const isSignedIn = state.otherAccount !== undefined;

  if (page === 'sent' || (page === 'forgot' && request.isAccepted)) {
    return (
      <RecoveryResult
        email={state.isReloaded ? undefined : SAM.email}
        request={request}
        isSignedIn={false}
        nextPath="?state=try"
        startPath="?state=forgot-invalid"
      />
    );
  }
  return (
    <div ref={box} className="contents">
      {page === 'forgot' ? (
        <ForgotPasswordForm request={request} isSignedIn={false} nextPath="?state=try" />
      ) : (
        <ResetPassword
          status={answer.isPending && page === 'ready' ? 'pending' : page}
          error={answer.error}
          onReset={() => send(() => setPage('done'))}
          isSignedIn={isSignedIn}
          otherAccount={state.otherAccount}
          signInPath="?state=try"
          appPath="?state=done"
          forgotPasswordPath="?state=forgot"
        />
      )}
    </div>
  );
}
