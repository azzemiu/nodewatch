import { type RefObject, useEffect, useState } from 'react';

/** Whether at least the given share of the element is visible, so that hidden ones can rest. */
export function useIsVisible(element: RefObject<Element | null>, share: number): boolean {
  const [isVisible, setIsVisible] = useState(false);
  useEffect(() => {
    if (!element.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // `isIntersecting` alone would also be true for a single visible line.
        const latest = entries.at(-1);
        if (latest) setIsVisible(latest.intersectionRatio >= share - 0.01);
      },
      { threshold: share },
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element, share]);
  return isVisible;
}
