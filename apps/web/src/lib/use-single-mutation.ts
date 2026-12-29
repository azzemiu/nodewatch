import {
  useMutation,
  type UseMutationOptions,
  type UseMutationResult,
} from '@tanstack/react-query';
import { useRef } from 'react';

/**
 * A mutation that ignores a second call while the first one runs. `isPending` alone is not enough,
 * because it appears only with the next render, and two quick clicks can come before that.
 */
export function useSingleMutation<Result, Variables = void>({
  mutationFn,
  ...options
}: Omit<UseMutationOptions<Result, Error, Variables>, 'mutationFn'> & {
  mutationFn: (variables: Variables) => Promise<Result>;
}): UseMutationResult<Result, Error, Variables> {
  const isRunning = useRef(false);
  const mutation = useMutation<Result, Error, Variables>({
    ...options,
    mutationFn: async (variables) => {
      try {
        return await mutationFn(variables);
      } finally {
        isRunning.current = false;
      }
    },
  });
  const mutate: typeof mutation.mutate = (...args) => {
    if (isRunning.current) return;
    isRunning.current = true;
    mutation.mutate(...args);
  };
  return { ...mutation, mutate };
}
