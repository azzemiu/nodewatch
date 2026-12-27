import { type RefObject, useRef } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { ThemeSwitch } from '@/features/theme/theme-switch';
import { useIsKnownUser } from '@/lib/auth/use-auth';
import { GET_STARTED, OPEN_APP, SIGN_IN, START_ACTION, START_LINKS } from './start-links';

const ITEM =
  'flex h-12 items-center rounded-md px-3 text-lg transition-colors hover:bg-accent active:bg-accent aria-current:font-semibold aria-current:text-brand';

interface StartMenuProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Gets the focus back when the menu closes without leading elsewhere. */
  openedBy: RefObject<HTMLButtonElement | null>;
  /** The section that the visitor was reading. */
  current: string | undefined;
}

/** The links of the start page on small screens. */
export function StartMenu({ isOpen, onOpenChange, openedBy, current }: StartMenuProps) {
  const isLeaving = useRef(false);
  const isKnownUser = useIsKnownUser();
  const action = isKnownUser ? OPEN_APP : GET_STARTED;
  const leave = () => {
    isLeaving.current = true;
    onOpenChange(false);
  };
  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // After a link, the layout has already moved the focus to its destination.
          if (!isLeaving.current) openedBy.current?.focus();
          isLeaving.current = false;
        }}
      >
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
          <SheetDescription className="sr-only">Links of the start page</SheetDescription>
        </SheetHeader>
        <nav aria-label="Menu" className="px-1">
          <ul>
            <li>
              <Link
                to={START_ACTION.to}
                state={START_ACTION.state}
                onClick={leave}
                className={ITEM}
              >
                {START_ACTION.label}
              </Link>
            </li>
            {START_LINKS.map(({ to, label, section }) => (
              <li key={to}>
                <Link
                  to={to}
                  onClick={leave}
                  {...(section !== undefined &&
                    section === current && { 'aria-current': 'location' })}
                  className={ITEM}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto flex flex-col gap-4 p-4">
          <div className="sm:hidden">
            <ThemeSwitch hasLabels />
          </div>
          <div className="flex gap-3">
            {!isKnownUser && (
              <Button asChild variant="outline" size="lg" className="h-11 min-w-0 flex-1 px-3">
                <Link to={SIGN_IN.to} onClick={leave}>
                  {SIGN_IN.label}
                </Link>
              </Button>
            )}
            <Button asChild size="lg" className="h-11 min-w-0 flex-1 px-3">
              <Link to={action.to} onClick={leave}>
                {action.label}
              </Link>
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
