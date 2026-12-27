import { ApiError } from '@/lib/api/api-error';

const KEY = 'nodewatch-refresh-started';
/** Longer than most answers take, and short enough to wait for. */
const WAIT_MS = 3_000;

/** The last refresh of this page that failed. It is not running any more. */
let failedStart: number | undefined;

function readStart(): number {
  try {
    return Number(localStorage.getItem(KEY));
  } catch {
    return 0;
  }
}

/** Contains only the time. If the storage is blocked, pages do not wait for each other. */
function writeStart(startedAt: number | undefined): void {
  try {
    if (startedAt === undefined) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(startedAt));
  } catch {
    // Nothing else depends on it.
  }
}

/** The browser has the answer, together with its cookie. */
const isAnswered = (error: unknown) =>
  error instanceof ApiError && (error.kind === 'http' || error.kind === 'invalid-response');

/**
 * Runs a refresh after the one of a page that was reloaded or closed meanwhile. The browser
 * finishes that request, but the page has given up its lock. Sending the old cookie before the
 * new one arrives would end the session. Needs the lock.
 */
export async function afterRunningRefresh<T>(refresh: () => Promise<T>): Promise<T> {
  const start = readStart();
  const passed = Date.now() - start;
  // Negative after the clock was changed.
  if (start !== failedStart && passed >= 0 && passed < WAIT_MS) {
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS - passed));
  }
  const startedAt = Date.now();
  writeStart(startedAt);
  try {
    const result = await refresh();
    writeStart(undefined);
    return result;
  } catch (error) {
    // Otherwise the next page has to wait, because some browsers let requests fail when a page
    // closes, although they continue.
    if (isAnswered(error)) writeStart(undefined);
    failedStart = startedAt;
    throw error;
  }
}
