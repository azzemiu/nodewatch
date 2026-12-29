import { ApiError } from './api/api-error';

/** Nobody knows whether the change was made. */
export class UnknownOutcomeError extends Error {
  override readonly name = 'UnknownOutcomeError';
  constructor(
    /** Whether the data was loaded afterwards, without the change. */
    readonly wasChecked: boolean,
    cause?: unknown,
  ) {
    super('The result of the request is unknown', { cause });
  }
}

/** A rejection by the API is certain. After anything else, the change may have been made. */
const isCertain = (error: unknown): boolean =>
  !(error instanceof ApiError) ||
  (error.kind === 'http' && error.status !== undefined && error.status < 500);

/**
 * Sends a change once and never repeats it. When its answer gets lost, `check` looks whether it
 * was made. It returns what the change would have returned, or undefined if it was not made.
 */
export async function withKnownOutcome<T>(
  change: () => Promise<T>,
  check: () => Promise<T | undefined>,
): Promise<T> {
  try {
    return await change();
  } catch (error) {
    if (isCertain(error)) throw error;
    return findOutcome(check, error);
  }
}

/** Looks whether a change was made whose answer got lost. Never sends the change itself. */
export async function findOutcome<T>(
  check: () => Promise<T | undefined>,
  cause?: unknown,
): Promise<T> {
  let found: T | undefined;
  try {
    found = await check();
  } catch (failure) {
    if (!(failure instanceof ApiError)) throw failure;
    throw new UnknownOutcomeError(false, cause ?? failure);
  }
  if (found === undefined) throw new UnknownOutcomeError(true, cause);
  return found;
}
