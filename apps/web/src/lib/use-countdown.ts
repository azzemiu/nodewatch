import { useCallback, useSyncExternalStore } from 'react';

const secondsUntil = (time: number | undefined) =>
  Math.max(0, Math.ceil(((time ?? 0) - Date.now()) / 1000));

/** The seconds until a time, and 0 afterwards. Follows the clock, also in a sleeping tab. */
export function useCountdown(until: number | undefined): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (secondsUntil(until) === 0) return () => {};
      const timer = setInterval(() => {
        onChange();
        if (secondsUntil(until) === 0) clearInterval(timer);
      }, 500);
      return () => clearInterval(timer);
    },
    [until],
  );
  return useSyncExternalStore(subscribe, () => secondsUntil(until));
}
