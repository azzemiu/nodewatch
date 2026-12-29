import { z } from 'zod';

const NAME = 'nodewatch-auth';

/** Why a session ended: the user ended it, or the API no longer accepts it. */
export type EndReason = 'signed-out' | 'expired';

/**
 * - `ended`: this session is over. Tabs with another session ignore it.
 * - `changed`: the cookie may belong to another session now, for example after signing in.
 * - `missing`: a tab that was opened found no session, so the others may have lost theirs.
 * - `account`: the profile or the sessions of the user have changed, so they are loaded again.
 *
 * Never add tokens, passwords or personal data.
 */
const messageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ended'),
    sessionId: z.string(),
    reason: z.enum(['signed-out', 'expired']),
  }),
  z.object({ type: z.literal('changed') }),
  z.object({ type: z.literal('missing') }),
  z.object({ type: z.literal('account') }),
]);
export type TabMessage = z.infer<typeof messageSchema>;

/**
 * Coordinates the tabs of one browser, which share the refresh cookie. All browsers that
 * the application supports have both APIs, but Web Locks need HTTPS or localhost.
 */
export class TabCoordinator {
  /** Without Web Locks, only the requests of this tab wait for each other. */
  readonly hasSharedLock = typeof navigator !== 'undefined' && 'locks' in navigator;
  private queue: Promise<unknown> = Promise.resolve();
  private channel: BroadcastChannel | undefined;

  /** Runs one task at a time in all tabs. A task must not start another one and wait for it. */
  exclusive<T>(task: () => Promise<T>): Promise<T> {
    if (this.hasSharedLock) return navigator.locks.request(NAME, task);
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result;
  }

  open(onMessage: (message: TabMessage) => void): void {
    if (this.channel || typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(NAME);
    this.channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      const message = messageSchema.safeParse(data);
      // Another version of the application may be open in another tab.
      if (message.success) onMessage(message.data);
    };
  }

  /** Call this within the task that changed the cookie, so that messages keep their order. */
  post(message: TabMessage): void {
    this.channel?.postMessage(message);
  }

  close(): void {
    this.channel?.close();
    this.channel = undefined;
  }
}
