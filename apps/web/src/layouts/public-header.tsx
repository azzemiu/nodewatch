import { Menu } from 'lucide-react';
import { lazy, Suspense, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useMatch } from 'react-router';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { Button } from '@/components/ui/button';
import { ThemeSwitch } from '@/features/theme/theme-switch';
import { useIsKnownUser } from '@/lib/auth/use-auth';
import { cn } from '@/lib/utils';
import { GET_STARTED, OPEN_APP, SIGN_IN, START_LINKS } from './start-links';
import { useCurrentSection } from './use-current-section';

// Loaded on demand, so that pages without a menu do not carry it.
const loadMenu = () => import('./start-menu');
const StartMenu = lazy(async () => ({ default: (await loadMenu()).StartMenu }));

const SECTIONS = START_LINKS.flatMap(({ section }) => section ?? []);

function subscribeToScroll(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true });
  return () => window.removeEventListener('scroll', onChange);
}

function Logo() {
  return (
    <Link to="/" className="flex min-h-11 items-center rounded-sm">
      <NodewatchLogo width={152} />
    </Link>
  );
}

/** Gets a line once the content scrolls under it. */
function StartHeader() {
  const isScrolled = useSyncExternalStore(subscribeToScroll, () => window.scrollY > 8);
  const [isOpen, setIsOpen] = useState(false);
  const [wasOpened, setWasOpened] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const current = useCurrentSection(SECTIONS);
  const isKnownUser = useIsKnownUser();
  const action = isKnownUser ? OPEN_APP : GET_STARTED;

  return (
    <header
      className={cn(
        'sticky top-0 z-sticky border-b transition-[border-color] duration-slow',
        'bg-background',
        !isScrolled && 'border-transparent',
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6 lg:px-8">
        <Logo />
        <nav aria-label="Main" className="ml-2 hidden lg:block lg:ml-6">
          <ul className="flex xl:gap-1">
            {START_LINKS.map(({ to, label, section }) => {
              const isCurrent = section !== undefined && section === current;
              return (
                // The footer has the link without a section too, and here space is short.
                <li key={to} className={cn('relative', section === undefined && 'max-xl:hidden')}>
                  <Button
                    asChild
                    variant="ghost"
                    className="px-2.5 text-muted-foreground aria-current:text-foreground xl:px-3.5 pointer-coarse:h-11"
                  >
                    <Link to={to} {...(isCurrent && { 'aria-current': 'location' })}>
                      {label}
                    </Link>
                  </Button>
                  {/* The line of the page, at the edge of the header. */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute inset-x-2.5 top-[calc(100%+0.625rem)] h-1 origin-left rounded-full bg-brand transition-transform duration-slow ease-out xl:inset-x-3.5 pointer-coarse:top-[calc(100%+0.375rem)]',
                      !isCurrent && 'scale-x-0',
                    )}
                  />
                </li>
              );
            })}
          </ul>
        </nav>
        {/* On phones, the menu contains it, with more room for each choice. */}
        <div className="ml-auto max-sm:hidden">
          <ThemeSwitch />
        </div>
        {!isKnownUser && (
          <Button asChild variant="ghost" className="max-sm:hidden pointer-coarse:h-11">
            <Link to={SIGN_IN.to}>{SIGN_IN.label}</Link>
          </Button>
        )}
        {/* Everything is in the menu too, also this one on the smallest phones. */}
        <Button asChild className="max-sm:ml-auto max-[22rem]:hidden pointer-coarse:h-11">
          <Link to={action.to}>{action.label}</Link>
        </Button>
        <Button
          ref={menuButton}
          variant="ghost"
          size="icon-lg"
          aria-label="Menu"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          className="-mr-2.5 size-11 max-[22rem]:ml-auto lg:hidden"
          onPointerEnter={() => void loadMenu()}
          onClick={() => {
            setWasOpened(true);
            setIsOpen(true);
          }}
        >
          <Menu aria-hidden="true" className="size-5" />
        </Button>
      </div>
      {wasOpened && (
        <Suspense>
          <StartMenu
            isOpen={isOpen}
            onOpenChange={setIsOpen}
            openedBy={menuButton}
            current={current}
          />
        </Suspense>
      )}
    </header>
  );
}

/** The start page has its own header with links. All other public pages have a plain one. */
export function PublicHeader() {
  const isStart = useMatch('/') !== null;
  if (isStart) return <StartHeader />;
  return (
    <header className="border-b bg-surface">
      <div className="mx-auto flex min-h-16 w-full max-w-5xl flex-wrap items-center justify-between px-4 sm:px-6">
        <Logo />
        <ThemeSwitch />
      </div>
    </header>
  );
}
