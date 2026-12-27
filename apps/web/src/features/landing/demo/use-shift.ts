import { useLayoutEffect, useRef } from 'react';
import { EASE_OUT } from './motion';
import { isMotionReduced } from './use-reduced-motion';

/**
 * Lets a row of checks glide on when new ones arrive, as on a paper that moves under a pen. Set
 * the returned ref on a layer inside a clipped window. `places` is how many checks fit into the
 * size of the layer. Shifts add up, so a new one may begin before the last has ended.
 */
export function useShift(checks: readonly { id: string }[], places: number, axis: 'X' | 'Y' = 'X') {
  const layer = useRef<HTMLDivElement>(null);
  const latest = checks.at(-1)?.id;
  const known = useRef(latest);

  useLayoutEffect(() => {
    const before = checks.findIndex(({ id }) => id === known.current);
    known.current = latest;
    const count = checks.length - 1 - before;
    // Nothing glides back to an earlier time.
    if (before < 0 || count === 0 || isMotionReduced()) return;
    layer.current?.animate?.(
      [
        { transform: `translate${axis}(${(count / places) * 100}%)` },
        { transform: `translate${axis}(0)` },
      ],
      { duration: Math.min(340 + count * 80, 900), easing: EASE_OUT, composite: 'add' },
    );
    // `latest` stands for the checks, which are a new list in every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest]);
  return layer;
}
