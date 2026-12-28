export const RECOVERY_PERIOD_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The moment from which a deleted workspace can no longer be restored. */
export function restorableUntil(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + RECOVERY_PERIOD_DAYS * DAY_MS);
}

/** Workspaces that were deleted after this moment can be restored. For queries. */
export function restorableSince(now: Date): Date {
  return new Date(now.getTime() - RECOVERY_PERIOD_DAYS * DAY_MS);
}

export function isRestorable(deletedAt: Date, now: Date): boolean {
  return now < restorableUntil(deletedAt);
}
