import { type RefObject, useLayoutEffect, useRef } from 'react';
import { EASE_OUT, GHOST } from './motion';
import { EASE_TRAVEL } from './pace';
import { isMotionReduced } from './use-reduced-motion';

interface Place {
  x: number;
  y: number;
}

/** The place in the layout, without the animations that are running. */
function placeOf(element: HTMLElement, container: HTMLElement): Place {
  const place = { x: 0, y: 0 };
  let current: Element | null = element;
  while (current instanceof HTMLElement && current !== container) {
    place.x += current.offsetLeft;
    place.y += current.offsetTop;
    current = current.offsetParent;
  }
  return place;
}

/**
 * Lets elements with `data-move` glide to their new place after a change of `step`, also into
 * another parent. The value of the attribute identifies an element. The container needs a
 * position, such as `relative`.
 *
 * - `data-lift` raises the element above the others on its way and sets it down at the end.
 * - `data-enter` lets it appear when it is new, but not together with the whole picture.
 * - `data-delay` is the time in milliseconds until it begins.
 *
 * The layout changes at once, so nothing depends on the animations. They add up, so a new one
 * continues from where the last one is.
 */
export function useMoves(container: RefObject<HTMLElement | null>, step: number | string) {
  const known = useRef<{ width: number; places: Map<string, Place> }>(undefined);

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const elements = [...root.querySelectorAll<HTMLElement>('[data-move]')].filter(
      (element) => !element.closest(`.${GHOST}`),
    );
    const places = new Map(
      elements.map((element) => [element.dataset['move'] ?? '', placeOf(element, root)]),
    );
    const before = known.current;
    known.current = { width: root.offsetWidth, places };
    // After a change of the size, the old places mean nothing.
    if (!before || before.width !== root.offsetWidth || isMotionReduced()) return;

    const shifts = new Map<Element, Place>();
    for (const element of elements) {
      const { move = '', lift, enter, delay = '0' } = element.dataset;
      const outer = element.parentElement?.closest('[data-move]');
      const timing = { delay: Number(delay), easing: EASE_OUT, fill: 'backwards' } as const;
      const old = before.places.get(move);
      const place = places.get(move);
      if (!old || !place) {
        const isPartOfNew = outer && !before.places.has(outer.getAttribute('data-move') ?? '');
        if (enter !== undefined && !isPartOfNew) {
          element.animate?.([{ opacity: 0, transform: 'translateY(-6px)' }, {}], {
            ...timing,
            duration: 320,
          });
        }
        continue;
      }
      const shift = { x: old.x - place.x, y: old.y - place.y };
      shifts.set(element, shift);
      // What moves with its surroundings needs only the rest.
      const carried = (outer && shifts.get(outer)) ?? { x: 0, y: 0 };
      const [x, y] = [shift.x - carried.x, shift.y - carried.y];
      if (x === 0 && y === 0) continue;

      const isLifted = lift !== undefined;
      element.animate?.(
        [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }],
        {
          ...timing,
          duration: isLifted ? 520 : 380,
          easing: isLifted ? EASE_TRAVEL : EASE_OUT,
          composite: 'add',
        },
      );
      if (isLifted) {
        const raised = { scale: '1.03', boxShadow: 'var(--shadow-lg)', zIndex: 1 };
        element.animate?.(
          [{ zIndex: 1 }, { ...raised, offset: 0.25 }, { ...raised, offset: 0.7 }, { zIndex: 1 }],
          { delay: Number(delay), duration: 640, easing: 'ease-in-out' },
        );
      }
    }
  }, [container, step]);
}
