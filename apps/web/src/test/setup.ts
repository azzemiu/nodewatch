import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

// jsdom has no layout, so it lacks these functions.
beforeEach(() => {
  setSystemTheme('light');
  window.scrollTo = () => {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  document.documentElement.className = '';
});

const listeners = new Set<() => void>();

/** Simulates the theme setting of the operating system. */
export function setSystemTheme(theme: 'light' | 'dark'): void {
  window.matchMedia = (media) =>
    ({
      media,
      matches: theme === 'dark',
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    }) as unknown as MediaQueryList;
  for (const listener of listeners) listener();
}
