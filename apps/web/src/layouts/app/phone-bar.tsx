import { ChevronsUpDown, CircleUser, LogOut, Menu } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Appearance } from '@/features/theme/appearance';
import { WorkspaceSwitcher } from '@/features/workspaces/workspace-switcher';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { ACCOUNT_PATH } from '@/lib/account-paths';
import { SETTINGS } from './destinations';
import { Destinations, Entry, SwitcherLabel } from './sidebar';
import { InvitationsLink } from './invitations-link';
import type { Leaving } from './use-leaving';
import type { ShownWorkspace } from './use-shown-workspace';

const BAR =
  'sticky top-0 z-sticky flex min-h-14 shrink-0 items-center justify-between gap-2 border-b bg-sidebar px-2';
const ROW =
  'type-small flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 text-left text-sidebar-foreground hover:bg-accent';

export function EmptyPhoneBar() {
  return (
    <div className={BAR}>
      <NodewatchLogo variant="mark" width={24} className="ml-2" />
    </div>
  );
}

interface PhoneBarProps {
  shown: ShownWorkspace;
  onSignOut: () => void;
  isSigningOut: boolean;
  leaving: Leaving;
}

/** The navigation on phones: the workspace, and everything else in a menu. */
export function PhoneBar({ shown, onSignOut, isSigningOut, leaving }: PhoneBarProps) {
  const [isSwitcherOpen, setSwitcherOpen] = useState(false);
  const [isMenuOpen, setMenuOpen] = useState(false);
  const { data: user } = useCurrentUser();
  const workspace = shown.status === 'ready' ? shown.workspace : undefined;
  const leave = () => {
    leaving.leave();
    setMenuOpen(false);
  };
  return (
    <header className={BAR}>
      <WorkspaceSwitcher
        currentId={workspace?.id}
        isOpen={isSwitcherOpen}
        onOpenChange={setSwitcherOpen}
        side="bottom"
        onLeave={leaving.leave}
        onCloseAutoFocus={leaving.onCloseAutoFocus}
        renderLink={(props) => <InvitationsLink {...props} />}
      >
        <button
          type="button"
          className="flex min-h-12 min-w-0 items-center gap-2.5 rounded-md px-2 text-left hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent"
        >
          <NodewatchLogo variant="mark" width={24} decorative className="shrink-0" />
          <span className="min-w-0">
            <SwitcherLabel shown={shown} />
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </WorkspaceSwitcher>
      <Sheet open={isMenuOpen} onOpenChange={setMenuOpen}>
        <SheetTrigger asChild>
          <button
            type="button"
            aria-label="Menu"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-sidebar-accent"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
        </SheetTrigger>
        <SheetContent
          onCloseAutoFocus={leaving.onCloseAutoFocus}
          className="w-[min(20rem,calc(100vw-3rem))] gap-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="pb-0">
            <SheetTitle>Menu</SheetTitle>
            <SheetDescription className="wrap-anywhere">
              {workspace?.name ?? 'No workspace is open.'}
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-5 px-2.5">
            {workspace && <Destinations workspaceId={workspace.id} onLeave={leave} />}
            {workspace && <Entry item={SETTINGS} isCompact={false} workspaceId={workspace.id} />}
            <div className="border-t px-2.5 pt-5">
              <Appearance />
            </div>
            <div className="mt-auto border-t pt-3">
              {user && (
                <p className="type-small px-2.5 pb-2 wrap-anywhere">
                  <span className="font-medium">
                    {user.firstName} {user.lastName}
                  </span>
                  <span className="type-caption block text-muted-foreground">{user.email}</span>
                </p>
              )}
              <Link to={ACCOUNT_PATH} onClick={leave} className={ROW}>
                <CircleUser aria-hidden="true" className="size-4.5 text-muted-foreground" />
                Your account
              </Link>
              <button
                type="button"
                aria-disabled={isSigningOut}
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className={ROW}
              >
                <LogOut aria-hidden="true" className="size-4.5 text-muted-foreground" />
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
