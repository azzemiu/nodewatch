import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';

/**
 * Somebody can open a menu while the next page is still on its way. Taking the focus out of it
 * would close it in the moment in which they choose something.
 */
const isInOpenMenu = () =>
  Boolean(
    document.activeElement?.closest('[data-state="open"]:is([role="dialog"], [role="menu"])'),
  );

/**
 * Moves the focus to a new page, or to the section that a link names, so that screen readers
 * and the keyboard continue there. Sections need `tabIndex={-1}`, and so does the element that
 * gets the returned reference. Each layout uses this once.
 *
 * An address that the visitor changes by hand has no key of its own. The router takes it for the
 * page before and restores that position, so here the section must also be scrolled to.
 */
export function useFocusOnNavigation() {
  const main = useRef<HTMLElement>(null);
  const { pathname, hash, key } = useLocation();
  // Opening or reloading the application is no navigation, and the browser has the focus then.
  const isArrival = useNavigationType() !== NavigationType.Pop;
  const previous = useRef<{ pathname: string; hash: string; key: string }>(undefined);
  // Before the page is visible. Later, this could take the focus from somebody who already types.
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { pathname, hash, key };
    if (!before) {
      // The page before had another layout, which took the focus with it.
      if (isArrival) main.current?.focus({ preventScroll: true });
      return;
    }
    if (before.key === key && before.hash === hash) return;
    const section = hash ? document.getElementById(hash.slice(1)) : null;
    if (section) {
      section.focus({ preventScroll: true });
      if (before.key === key) section.scrollIntoView();
    } else if (before.pathname !== pathname && !isInOpenMenu())
      main.current?.focus({ preventScroll: true });
  }, [pathname, hash, key, isArrival]);
  return main;
}
