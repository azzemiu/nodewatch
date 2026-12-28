import { CircleUser, LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { useCurrentUser } from '@/lib/auth/use-auth';
import type { Leaving } from './use-leaving';

export const ACCOUNT_PATH = '/app/account';

/** The first letter counts as people see it, also for emoji and combined signs. */
const first = (text: string) => [...new Intl.Segmenter().segment(text.trim())][0]?.segment ?? '';

export function Initials({ className, isBusy }: { className?: string; isBusy?: boolean }) {
  const { data: user } = useCurrentUser();
  return (
    <Avatar aria-hidden="true" className={className}>
      <AvatarFallback className="bg-sidebar-accent text-[0.6875rem] font-medium text-sidebar-accent-foreground">
        {isBusy ? (
          <Spinner className="size-3.5" />
        ) : user ? (
          (first(user.firstName) + first(user.lastName)).toUpperCase()
        ) : (
          <CircleUser className="size-4" />
        )}
      </AvatarFallback>
    </Avatar>
  );
}

interface AccountMenuProps {
  side: 'right' | 'bottom';
  onSignOut: () => void;
  leaving: Leaving;
  /** The button. Gets the name of the user, once it is known. */
  children: (name: string) => ReactNode;
}

/** Signing out works also when the profile could not be loaded. */
export function AccountMenu({ side, onSignOut, leaving, children }: AccountMenuProps) {
  const { data: user } = useCurrentUser();
  const name = user ? `${user.firstName} ${user.lastName}` : 'Your account';
  return (
    // Not modal, so that one click outside is enough to go on.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>{children(name)}</DropdownMenuTrigger>
      <DropdownMenuContent
        side={side}
        align="end"
        onCloseAutoFocus={leaving.onCloseAutoFocus}
        className="w-60 max-w-[calc(100vw-1rem)]"
      >
        {user && (
          <>
            <DropdownMenuLabel className="wrap-anywhere">
              {name}
              <span className="type-caption block font-normal text-muted-foreground">
                {user.email}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem asChild className="pointer-coarse:min-h-11">
          <Link to={ACCOUNT_PATH} onClick={leaving.leave}>
            <CircleUser aria-hidden="true" />
            Your account
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onSignOut} className="pointer-coarse:min-h-11">
          <LogOut aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
