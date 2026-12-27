import { useEffect, useRef } from 'react';
import { Outlet, ScrollRestoration, useLocation, useMatch } from 'react-router';
import { PublicFooter } from './public-footer';
import { PublicHeader } from './public-header';

/**
 * Moves the focus to a new page, or to the section that a link names, so that screen readers
 * and the keyboard continue there. Sections need `tabIndex={-1}`.
 *
 * An address that the visitor changes by hand has no key of its own. The router takes it for the
 * page before and restores that position, so here the section must also be scrolled to.
 */
function useFocusOnNavigation() {
  const main = useRef<HTMLElement>(null);
  const { pathname, hash, key } = useLocation();
  const previous = useRef({ pathname, hash, key });
  useEffect(() => {
    const before = previous.current;
    if (before.key === key && before.hash === hash) return;
    previous.current = { pathname, hash, key };
    const section = hash ? document.getElementById(hash.slice(1)) : null;
    if (section) {
      section.focus({ preventScroll: true });
      if (before.key === key) section.scrollIntoView();
    } else if (before.pathname !== pathname) main.current?.focus({ preventScroll: true });
  }, [pathname, hash, key]);
  return main;
}

/** For pages that need no account. */
export function PublicLayout() {
  const main = useFocusOnNavigation();
  const isStart = useMatch('/') !== null;
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-overlay focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <PublicHeader />
      <main id="main" ref={main} tabIndex={-1} className="flex-1 scroll-mt-16 outline-none">
        <Outlet />
      </main>
      {isStart && <PublicFooter />}
      <ScrollRestoration />
    </div>
  );
}
