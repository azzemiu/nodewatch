import { cleanup } from '@testing-library/react';
import { vi } from 'vitest';

/** jsdom has no Web Locks. This keeps the order and allows one holder, like exclusive locks. */
export function stubLocks() {
  const stats = { running: 0, mostRunning: 0 };
  let queue: Promise<unknown> = Promise.resolve();
  const locks = {
    request: (_name: string, task: () => Promise<unknown>) => {
      const result = queue.then(async () => {
        stats.mostRunning = Math.max(stats.mostRunning, ++stats.running);
        try {
          return await task();
        } finally {
          stats.running--;
        }
      });
      queue = result.catch(() => {});
      return result;
    },
  };
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
  return stats;
}

/** Removes the page first, because its last effects may still ask for a lock. */
export function removeLocks(): void {
  cleanup();
  Reflect.deleteProperty(navigator, 'locks');
}

/** Delivers to all other channels in a later task, like browsers. Returns all messages. */
export function stubChannels(): unknown[] {
  const open = new Set<FakeChannel>();
  const messages: unknown[] = [];
  class FakeChannel {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    constructor() {
      open.add(this);
    }
    postMessage(data: unknown) {
      messages.push(data);
      for (const channel of open) {
        if (channel !== this) setTimeout(() => open.has(channel) && channel.onmessage?.({ data }));
      }
    }
    close() {
      open.delete(this);
    }
  }
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  return messages;
}

export function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
}
