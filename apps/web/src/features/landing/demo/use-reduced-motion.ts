import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export const isMotionReduced = () => window.matchMedia(QUERY).matches;

/** For timers, which style sheets cannot stop. Follows changes of the system setting. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, isMotionReduced);
}
