import { useEffect, useState } from 'react';

/**
 * The section that the visitor reads now: the one under a line in the upper part of the screen.
 * Undefined between the sections with an ID, such as in the introduction.
 */
export function useCurrentSection(ids: readonly string[]): string | undefined {
  const [current, setCurrent] = useState<string>();
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        // Those that are left come first, so that they cannot remove the next one.
        for (const { isIntersecting, target } of entries.toSorted(
          (a, b) => Number(a.isIntersecting) - Number(b.isIntersecting),
        )) {
          setCurrent((before) =>
            isIntersecting ? target.id : before === target.id ? undefined : before,
          );
        }
      },
      { rootMargin: '-35% 0px -65% 0px' },
    );
    for (const id of ids) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [ids]);
  return current;
}
