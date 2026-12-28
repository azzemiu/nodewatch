import { ApiError } from '@/lib/api/api-error';
import { describeError } from '@/lib/describe-error';
import { useCountdown } from './use-countdown';

/**
 * What a form says about a failed attempt, and for how many seconds the API rejects further
 * ones. When that time is over, there is nothing left to say.
 */
export function useFailure(error: unknown): { text: string | undefined; seconds: number } {
  const until = error instanceof ApiError && error.status === 429 ? error.retryAt : undefined;
  const seconds = useCountdown(until);
  const isOver = until !== undefined && seconds === 0;
  return { text: isOver ? undefined : describeError(error), seconds };
}
