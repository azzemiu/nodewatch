import { useState } from 'react';
import { RegisterForm } from '@/features/auth/register-form';
import { RegistrationResult } from '@/features/auth/registration-result';
import { ApiError } from '@/lib/api/api-error';
import {
  failure,
  type FormState,
  type InventedAnswer,
  useFormState,
  useInventedResend,
} from './preview-parts';

interface RegisterState extends FormState {
  label: string;
  isAccepted?: boolean;
  /** Without the address, as after a reload. */
  isReloaded?: boolean;
  resend?: InventedAnswer;
}

const PHRASE = 'invented words only';
const COMPLETE = {
  firstName: 'Sam',
  lastName: 'Okafor',
  email: 'sam@example.com',
  password: PHRASE,
  confirmation: PHRASE,
};

/** The keys are the values of `?state=`. Every form can be sent, and the answer is invented. */
export const REGISTER_STATES: Record<string, RegisterState> = {
  register: { label: 'Empty, try it' },
  'register-partial': {
    label: 'Partly filled in',
    entries: { firstName: 'Sam', lastName: 'Okafor', email: 'sam@example.com' },
  },
  'register-filled': { label: 'Filled in', entries: COMPLETE },
  'register-missing': { label: 'Missing entries', isSent: true },
  'register-invalid': {
    label: 'Invalid entries',
    entries: { ...COMPLETE, firstName: '', email: 'sam@example', password: 'short' },
    isSent: true,
  },
  'register-mismatch': {
    label: 'Passwords do not match',
    entries: { ...COMPLETE, confirmation: 'invented words' },
    isSent: true,
  },
  'register-password': {
    label: 'Password, almost long enough',
    entries: { password: PHRASE.slice(0, 11) },
    focus: 'password',
  },
  'register-loading': { label: 'Loading', entries: COMPLETE, isPending: true },
  'register-rejected': {
    label: 'Rejected by the API',
    entries: COMPLETE,
    error: new ApiError('http', 'x', {
      status: 400,
      code: 'VALIDATION_ERROR',
      fieldErrors: [{ field: 'email', messages: ['x'] }],
    }),
  },
  'register-blocked': {
    label: 'Too many attempts',
    entries: COMPLETE,
    error: failure(429, 'RATE_LIMITED', 90),
  },
  'register-offline': {
    label: 'No connection',
    entries: COMPLETE,
    error: new ApiError('network', 'network'),
  },
  'register-accepted': { label: 'Accepted', isAccepted: true },
  'register-waiting': { label: 'Accepted, pause', isAccepted: true, resend: { waitSeconds: 60 } },
  'register-resent': {
    label: 'Accepted, email requested again',
    isAccepted: true,
    resend: { isAccepted: true, waitSeconds: 60 },
  },
  'register-reloaded': { label: 'Accepted, after a reload', isAccepted: true, isReloaded: true },
};

/** Registration with invented answers. The entries are ignored. */
export function RegisterPreview({ state }: { state: RegisterState }) {
  const { box, answer, send } = useFormState(state);
  const [result, setResult] = useState(state.isAccepted ?? false);
  const request = useInventedResend(state.resend);

  if (result) {
    return (
      <RegistrationResult
        email={state.isReloaded ? undefined : 'sam@example.com'}
        request={request}
        nextPath="?state=try"
        startPath="?state=register-filled"
      />
    );
  }
  return (
    <div ref={box} className="contents">
      <RegisterForm
        {...answer}
        onSubmit={() => send(() => setResult(true))}
        signInPath="?state=try"
      />
    </div>
  );
}
