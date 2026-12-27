import { Link, Outlet, ScrollRestoration } from 'react-router';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { ThemeSwitch } from '@/features/theme/theme-switch';
import { useFocusOnNavigation } from './use-focus-on-navigation';

/** The frame for signed-in users, until the application has its navigation. */
export function AppLayout() {
  const main = useFocusOnNavigation();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/app" className="flex min-h-11 items-center rounded-sm">
            <NodewatchLogo width={152} className="max-sm:h-auto max-sm:w-34" />
          </Link>
          <ThemeSwitch />
        </div>
      </header>
      <main ref={main} tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <ScrollRestoration />
    </div>
  );
}
