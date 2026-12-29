import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

// jsdom has no layout, so it lacks these functions.
beforeEach(() => {
  systemTheme = 'light';
  isMotionReduced = false;
  viewportWidth = 1440;
  window.matchMedia = matchMedia;
  observers.clear();
  window.IntersectionObserver = FakeIntersectionObserver as never;
  window.ResizeObserver = FakeResizeObserver;
  window.scrollTo = () => {};
  // Only for IDs, which need no escaping.
  window.CSS ??= {} as typeof CSS;
  CSS.escape = (text) => text;
  // Lists of options move the chosen one into view.
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  document.documentElement.className = '';
  delete document.documentElement.dataset['density'];
});

/** Sizes never change here. */
class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let systemTheme: 'light' | 'dark' = 'light';
let isMotionReduced = false;
let viewportWidth = 1440;
const listeners = new Set<() => void>();

const matchMedia = (media: string) =>
  ({
    media,
    get matches() {
      const maxWidth = /max-width: ([\d.]+)rem/.exec(media)?.[1];
      if (maxWidth) return viewportWidth <= Number(maxWidth) * 16;
      return media.includes('prefers-reduced-motion') ? isMotionReduced : systemTheme === 'dark';
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }) as unknown as MediaQueryList;

/** Simulates the theme setting of the operating system. */
export function setSystemTheme(theme: 'light' | 'dark'): void {
  systemTheme = theme;
  for (const listener of listeners) listener();
}

/** Simulates a window of this width, for what `useMedia` decides. There is still no layout. */
export function setViewportWidth(pixels: number): void {
  viewportWidth = pixels;
  for (const listener of listeners) listener();
}

/** Simulates the setting of the operating system for less motion. */
export function setReducedMotion(isReduced: boolean): void {
  isMotionReduced = isReduced;
  for (const listener of listeners) listener();
}

/** Those that observe at least one element. */
const observers = new Set<FakeIntersectionObserver>();

interface FakeEntry {
  target: Element;
  isIntersecting: boolean;
  intersectionRatio: number;
}

class FakeIntersectionObserver {
  readonly elements = new Set<Element>();
  constructor(readonly notify: (entries: FakeEntry[]) => void) {}
  observe(target: Element) {
    this.elements.add(target);
    observers.add(this);
    // Browsers report the first state immediately.
    this.notify([{ target, isIntersecting: false, intersectionRatio: 0 }]);
  }
  disconnect() {
    observers.delete(this);
  }
}

export const countObservers = () => observers.size;

/** Reports whether the elements that match the selector are visible now. */
export function setInSight(selector: string, isVisible = true): void {
  act(() => {
    for (const { elements, notify } of observers) {
      const entries = [...elements]
        .filter((element) => element.matches(selector))
        .map((target) => ({
          target,
          isIntersecting: isVisible,
          intersectionRatio: isVisible ? 1 : 0,
        }));
      if (entries.length > 0) notify(entries);
    }
  });
}
