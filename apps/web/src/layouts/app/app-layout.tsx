import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { toast } from 'sonner';
import { Notice } from '@/components/shared/notice';
import { Toaster } from '@/components/ui/sonner';
import { useSignOut } from '@/features/auth/use-account-actions';
import { useDensity } from '@/features/theme/density';
import { useAuth } from '@/lib/auth/use-auth';
import { describeError } from '@/lib/describe-error';
import { useFocusOnNavigation } from '../use-focus-on-navigation';
import { EmptyPhoneBar, PhoneBar } from './phone-bar';
import { EmptySidebar, Sidebar } from './sidebar';
import { useLeaving } from './use-leaving';
import { useShownWorkspace } from './use-shown-workspace';
import { useSidebar } from './use-sidebar';

/** Selects the tokens of the application, also for menus, which are outside of the page. */
function useAppTokens(): void {
  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    dataset['frame'] = 'app';
    return () => {
      delete dataset['frame'];
    };
  }, []);
}

/** The page glides to its new place when the sidebar changes, and is measured only once. */
function useGlide(page: RefObject<HTMLElement | null>, isCompact: boolean): void {
  const left = useRef<number>(undefined);
  useLayoutEffect(() => {
    const element = page.current;
    if (!element) return;
    const next = element.offsetLeft;
    const by = (left.current ?? next) - next;
    left.current = next;
    // jsdom has no animations.
    if (!by || !('animate' in element)) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate([{ translate: `${by}px 0` }, { translate: '0 0' }], {
      duration: 220,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    });
  }, [page, isCompact]);
}

/** On large screens the page scrolls and not the window, so the router does not do this. */
function useScrollToTop(page: RefObject<HTMLElement | null>): void {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    page.current?.scrollTo?.(0, 0);
  }, [page, pathname]);
}

interface NavigationProps extends Omit<Parameters<typeof PhoneBar>[0], 'shown'> {
  userId: string;
  isPhone: boolean;
  isCompact: boolean;
  onToggle: () => void;
}

function Navigation({ userId, isPhone, isCompact, onToggle, ...props }: NavigationProps) {
  const shown = useShownWorkspace(userId);
  return isPhone ? (
    <PhoneBar shown={shown} {...props} />
  ) : (
    <Sidebar shown={shown} isCompact={isCompact} onToggle={onToggle} {...props} />
  );
}

/**
 * The frame for signed-in users. It stays while the pages change. Guards are inside, so it is
 * also there while the session is being checked, without anything about a person.
 */
export function AppLayout() {
  const main = useFocusOnNavigation();
  const auth = useAuth();
  const signOut = useSignOut();
  const { isPhone, isCompact, toggle } = useSidebar();
  const leaving = useLeaving(main);
  useAppTokens();
  useDensity();
  useGlide(main, !isPhone && isCompact);
  useScrollToTop(main);

  const isSignedIn = auth.status === 'authenticated';
  return (
    <>
      <a
        href="#content"
        onClick={(event) => {
          // Without a change of the address, which would be another entry in the history.
          event.preventDefault();
          main.current?.focus();
        }}
        className="sr-only z-overlay rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh bg-sidebar max-md:flex-col md:h-dvh md:overflow-clip">
        {isSignedIn ? (
          <Navigation
            // Nothing of the previous person may stay, not even an open menu.
            key={auth.userId}
            userId={auth.userId}
            isPhone={isPhone}
            isCompact={isCompact}
            onToggle={toggle}
            onSignOut={() => void signOut.run()}
            isSigningOut={signOut.isPending}
            leaving={leaving}
          />
        ) : isPhone ? (
          <EmptyPhoneBar />
        ) : (
          <EmptySidebar isCompact={isCompact} />
        )}
        <main
          ref={main}
          id="content"
          tabIndex={-1}
          className="relative min-w-0 flex-1 bg-background outline-none md:my-2 md:mr-2 md:overflow-y-auto md:rounded-xl md:border"
        >
          {isSignedIn && signOut.error !== undefined && (
            <Notice
              title="Signing out was not confirmed"
              isUrgent
              onRetry={() => void signOut.run()}
              isRetrying={signOut.isPending}
            >
              {describeError(signOut.error)} Until it works, treat this browser as signed in.
            </Notice>
          )}
          <Outlet />
        </main>
      </div>
      {isSignedIn && <Messages key={auth.userId} />}
      <ScrollRestoration />
    </>
  );
}

/** They can name people, so they go away together with the user. */
function Messages() {
  useEffect(
    () => () => {
      toast.dismiss();
    },
    [],
  );
  return <Toaster />;
}
