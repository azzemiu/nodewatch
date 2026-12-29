import { useRef } from 'react';
import { findOutcome, UnknownOutcomeError, withKnownOutcome } from './outcome';
import { useAction } from './use-action';

interface SeriousActionOptions<Subject, Secrets, Result> {
  change: (subject: Subject, secrets: Secrets) => Promise<Result>;
  /** Looks whether the change was made, without changing anything. */
  check: (subject: Subject) => Promise<Result | undefined>;
  /** Corrects what is loaded. Also runs when the page was left meanwhile. */
  onDone: (result: Result, subject: Subject) => Promise<void> | void;
  onFailed?: (error: unknown) => void;
}

/**
 * A change that needs the password and must not happen twice, such as a transfer. It is sent once
 * for each decision of the user. While nobody knows whether it was made, `run` does nothing, and
 * only `lookAgain` leads on. Keep it above the dialog, so that closing the dialog does not
 * forget this. The secrets are never stored.
 */
export function useSeriousAction<Subject, Secrets, Result>({
  change,
  check,
  onDone,
  onFailed,
}: SeriousActionOptions<Subject, Secrets, Result>) {
  const subject = useRef<Subject>(undefined);
  const { run, reset, ...state } = useAction(async (attempt: () => Promise<Result>) => {
    try {
      const result = await attempt();
      await onDone(result, subject.current as Subject);
      return result;
    } catch (error) {
      onFailed?.(error);
      throw error;
    }
  });
  const isUnknown = state.error instanceof UnknownOutcomeError && !state.error.wasChecked;
  return {
    ...state,
    isUnknown,
    run: (next: Subject, secrets: Secrets): void => {
      if (isUnknown || state.isPending) return;
      subject.current = next;
      void run(() =>
        withKnownOutcome(
          () => change(next, secrets),
          () => check(next),
        ),
      );
    },
    lookAgain: (): void => {
      if (isUnknown) void run(() => findOutcome(() => check(subject.current as Subject)));
    },
    /** For a new dialog. An unknown outcome stays. */
    reset: (): void => {
      if (!isUnknown && !state.isPending) reset();
    },
  };
}
export type SeriousAction = Pick<
  ReturnType<typeof useSeriousAction<unknown, unknown, unknown>>,
  'isPending' | 'isUnknown' | 'error' | 'lookAgain'
>;
