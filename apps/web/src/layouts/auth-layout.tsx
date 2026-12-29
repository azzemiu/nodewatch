import '@/features/auth/auth.css';
import { ArrowLeft } from 'lucide-react';
import { Link, Outlet, ScrollRestoration } from 'react-router';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { ThemeSwitch } from '@/features/theme/theme-switch';
import { useFocusOnNavigation } from './use-focus-on-navigation';

const LINK =
  'type-small flex h-9 items-center gap-1.5 rounded-sm px-2 text-muted-foreground transition-colors hover:text-foreground pointer-coarse:h-11';

/**
 * For signing in and everything around an account: one column in the middle of the page, below
 * the symbol. The symbol and the frame stay when the page changes. A page starts with
 * `AuthHeading`, and its parts have the class `auth-enter`.
 */
export function AuthLayout() {
  const main = useFocusOnNavigation();
  return (
    <div className="auth-page flex min-h-dvh flex-col">
      {/* In the corners on larger screens, so that it takes no height from the form. */}
      <header className="flex shrink-0 flex-wrap items-center justify-between p-2 sm:p-4 md:absolute md:inset-x-0">
        <Link to="/" className={LINK}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          Start page
        </Link>
        <ThemeSwitch />
      </header>
      {/* The middle looks too low, so there is a little more space below than above. */}
      <div className="min-h-4 flex-4 md:min-h-6" />
      <main ref={main} tabIndex={-1} className="mx-auto w-full max-w-[26rem] px-4 outline-none">
        {/* The heading of every page says the name. */}
        <NodewatchLogo variant="mark" width={60} decorative className="mx-auto mb-7" />
        <Outlet />
      </main>
      <div className="min-h-2 flex-5" />
      <footer className="flex shrink-0 justify-center p-2 sm:p-4">
        <Link to="/status" className={LINK}>
          System status
        </Link>
      </footer>
      <ScrollRestoration />
    </div>
  );
}
