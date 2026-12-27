import { useEffect, useRef, useState } from 'react';
import type { EmailRequestState } from '@/features/auth/use-email-request';
import { ApiError } from '@/lib/api/api-error';

export const failure = (status: number, code: string, retryAfterSeconds?: number) =>
  new ApiError('http', code, { status, code, retryAfterSeconds });

/** The waiting time of an error begins when its state is opened, not when the page loaded. */
export const restart = (error: unknown): unknown =>
  error instanceof ApiError && error.retryAfterSeconds !== undefined
    ? failure(error.status ?? 429, error.code ?? '', error.retryAfterSeconds)
    : error;

/** As if somebody typed it. */
export function type(form: Element | null | undefined, name: string, text: string) {
  const field = form?.querySelector<HTMLInputElement>(`[name=${name}]`);
  if (!field) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

export interface FormState {
  /** Typed into the fields, by their names. */
  entries?: Record<string, string>;
  focus?: string;
  isSent?: boolean;
  isPending?: boolean;
  error?: unknown;
}

/** Brings the form in `box` into a state, and answers after a moment when it is sent. */
export function useFormState({ entries, focus, isSent, isPending = false, error }: FormState) {
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [answer, setAnswer] = useState<{ isPending: boolean; error?: unknown }>({ isPending });
  useEffect(() => {
    const form = box.current?.querySelector('form');
    for (const [name, text] of Object.entries(entries ?? {})) type(form, name, text);
    if (focus) form?.querySelector<HTMLElement>(`[name=${focus}]`)?.focus();
    if (isSent) form?.requestSubmit();
    // Afterwards, because the form takes every entry for a correction.
    if (error)
      timer.current = setTimeout(() => setAnswer({ isPending: false, error: restart(error) }), 0);
    return () => clearTimeout(timer.current);
  }, [entries, focus, isSent, error]);
  const send = (onAccepted: () => void) => {
    setAnswer({ isPending: true });
    timer.current = setTimeout(onAccepted, 1800);
  };
  return { box, answer, send };
}

export interface InventedAnswer {
  isPending?: boolean;
  isAccepted?: boolean;
  error?: unknown;
  waitSeconds?: number;
}

/** Like `useVerificationRequest`, but nothing is sent, and every address is accepted. */
export function useInventedResend(answer: InventedAnswer = {}): EmailRequestState {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [state, setState] = useState(() => arrive(answer));
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    ...state,
    onSend: () => {
      setState(arrive({ isPending: true }));
      timer.current = setTimeout(
        () => setState(arrive({ isAccepted: true, waitSeconds: 60 })),
        1200,
      );
    },
  };
}

function arrive({ isPending = false, isAccepted = false, error, waitSeconds }: InventedAnswer) {
  const until = waitSeconds === undefined ? undefined : Date.now() + waitSeconds * 1000;
  return { isPending, isAccepted, error: restart(error), until };
}
