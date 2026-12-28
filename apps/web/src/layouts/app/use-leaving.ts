import { type RefObject, useMemo, useRef } from 'react';

/**
 * A menu gives the focus back to its button when it closes. After a link, the focus belongs to
 * the new page instead. Call `leave` in the link, and pass the other one to the menu.
 */
export function useLeaving(page: RefObject<HTMLElement | null>) {
  const isLeaving = useRef(false);
  return useMemo(
    () => ({
      leave: () => {
        isLeaving.current = true;
      },
      onCloseAutoFocus: (event: Event) => {
        if (!isLeaving.current) return;
        isLeaving.current = false;
        event.preventDefault();
        page.current?.focus({ preventScroll: true });
      },
    }),
    [page],
  );
}
export type Leaving = ReturnType<typeof useLeaving>;
