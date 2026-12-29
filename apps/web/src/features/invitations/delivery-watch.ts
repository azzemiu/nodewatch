import type { InvitationResponse } from '@nodewatch/shared';

/** The pauses between two looks at an email that is on its way. After the last, nobody asks. */
const PAUSES_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];

/** The API is about to send the email, or sends it right now. */
export const isOnItsWay = ({ status, delivery }: InvitationResponse): boolean =>
  status === 'PENDING' && (delivery === 'PENDING' || delivery === 'SENDING');

/**
 * Decides when to look again whether emails were sent. Most are after a second. One that waits
 * for a mail server can take an hour, and is not worth asking all that time, so this stops after
 * a minute. It starts again when another email is on its way.
 */
export function createDeliveryWatch() {
  let watched = '';
  let start = 0;
  /**
   * `updates` counts the answers for this list so far. Each list has its own count, because the
   * same email can be in several. Returns the pause, or false when there is no need.
   */
  return (list: string, items: InvitationResponse[], updates: number): number | false => {
    const waiting = items.filter(isOnItsWay);
    const next = [list, ...waiting.map(({ id, lastSentAt }) => id + lastSentAt)].join();
    if (next !== watched) {
      watched = next;
      start = updates;
    }
    return waiting.length === 0 ? false : (PAUSES_MS[updates - start] ?? false);
  };
}
