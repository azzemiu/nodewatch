import { useCallback, useRef, useState } from 'react';

interface ActionState<Result> {
  isPending: boolean;
  /** For `describeError` and `getFieldErrors`. */
  error: unknown;
  /** Set after success. */
  data: Result | undefined;
  /** When the answer arrived, in milliseconds. */
  settledAt: number | undefined;
}

const IDLE = { isPending: false, error: undefined, data: undefined, settledAt: undefined };

/**
 * Runs an action that receives a password or a token from an email. Mutations of TanStack
 * Query would keep these values in their cache. This hook never stores the arguments.
 */
export function useAction<Args extends unknown[], Result>(
  action: (...args: Args) => Promise<Result>,
) {
  const [state, setState] = useState<ActionState<Result>>(IDLE);
  const running = useRef<Promise<boolean>>(undefined);

  /**
   * Resolves to whether the action succeeded, and never rejects. A second call while the
   * first one runs joins it, for example after a double click or in React StrictMode.
   */
  const run = (...args: Args): Promise<boolean> => {
    if (running.current) return running.current;
    setState({ ...IDLE, isPending: true });
    const result = action(...args)
      .then(
        (data) => {
          setState({ ...IDLE, data, settledAt: Date.now() });
          return true;
        },
        (error: unknown) => {
          setState({ ...IDLE, error, settledAt: Date.now() });
          return false;
        },
      )
      .finally(() => {
        running.current = undefined;
      });
    running.current = result;
    return result;
  };

  const reset = useCallback(() => setState(IDLE), []);
  return { ...state, run, reset };
}
