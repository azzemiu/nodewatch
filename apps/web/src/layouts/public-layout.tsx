import { Outlet, ScrollRestoration, useMatch } from 'react-router';
import { PublicFooter } from './public-footer';
import { PublicHeader } from './public-header';
import { useFocusOnNavigation } from './use-focus-on-navigation';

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
