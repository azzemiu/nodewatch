import { ChevronsUpDown, PanelLeft, SunMoon } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Hint } from '@/components/shared/hint';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Appearance } from '@/features/theme/appearance';
import { WorkspaceSwitcher } from '@/features/workspaces/workspace-switcher';
import { cn } from '@/lib/utils';
import { ROLE_NAMES } from '@/lib/workspaces/describe-workspace';
import { AccountMenu, Initials } from './account-menu';
import { type Destination, GROUPS, SETTINGS } from './destinations';
import { InvitationsLink } from './invitations-link';
import type { Leaving } from './use-leaving';
import type { ShownWorkspace } from './use-shown-workspace';

const ROW =
  'type-small relative flex min-h-(--density-nav) w-full shrink-0 items-center gap-3 rounded-md px-2.5 text-left text-sidebar-foreground pointer-coarse:min-h-11';
const ACTIVE_ROW = cn(
  ROW,
  'transition-colors hover:bg-sidebar-accent/70 hover:text-foreground aria-[current]:bg-sidebar-accent aria-[current]:font-medium aria-[current]:text-foreground data-[state=open]:bg-sidebar-accent',
);
const ICON = 'size-4.5 shrink-0 text-muted-foreground';

const isMac = /mac|iphone|ipad/i.test(navigator.userAgent);

interface EntryProps {
  item: Destination;
  isCompact: boolean;
  workspaceId: string;
  onClick?: () => void;
}

export function Entry({
  item: { label, Icon, path, hasSubpages },
  isCompact,
  workspaceId,
  onClick,
}: EntryProps) {
  const { pathname } = useLocation();
  const text = cn('flex-1 truncate', isCompact && 'sr-only');
  if (!path) {
    // Not a control, because it does nothing.
    return (
      <Hint text={`${label}, planned`} isOn={isCompact}>
        <span
          className={cn(
            ROW,
            'cursor-default text-muted-foreground',
            isCompact && 'justify-center px-0',
          )}
        >
          <Icon aria-hidden="true" className={cn(ICON, 'opacity-60')} />
          <span className={text}>{label}</span>
          <span className="sr-only">, planned</span>
          {!isCompact && (
            <span aria-hidden="true" className="type-tag font-normal">
              Planned
            </span>
          )}
        </span>
      </Hint>
    );
  }
  const target = path(workspaceId);
  // Addresses can contain the ID in upper case.
  const address = pathname.toLowerCase().replace(/\/$/, '');
  const isPage = address === target;
  const isCurrent = isPage || (hasSubpages === true && address.startsWith(`${target}/`));
  return (
    <Hint text={label} isOn={isCompact}>
      <Link
        to={target}
        aria-current={isPage ? 'page' : isCurrent || undefined}
        onClick={onClick}
        className={cn(
          ACTIVE_ROW,
          isCompact &&
            'justify-center px-0 aria-[current]:before:absolute aria-[current]:before:inset-y-2 aria-[current]:before:left-0 aria-[current]:before:w-0.75 aria-[current]:before:rounded-r-sm aria-[current]:before:bg-brand',
        )}
      >
        <Icon aria-hidden="true" className={cn(ICON, isCurrent && 'text-brand')} />
        <span className={text}>{label}</span>
      </Link>
    </Hint>
  );
}

/** The pages of a workspace, the same in the sidebar and in the menu on phones. */
export function Destinations({
  isCompact = false,
  workspaceId,
  onLeave,
}: {
  isCompact?: boolean;
  workspaceId: string;
  onLeave?: () => void;
}) {
  const entry = (item: Destination) => (
    <li key={item.label}>
      <Entry
        item={item}
        isCompact={isCompact}
        workspaceId={workspaceId}
        {...(onLeave && { onClick: onLeave })}
      />
    </li>
  );
  return (
    <nav aria-label="Workspace" className="flex shrink-0 flex-col gap-4">
      {GROUPS.map(({ label, items }) => (
        <div key={label}>
          {isCompact ? (
            <span aria-hidden="true" className="mx-2 mb-1.5 block h-px bg-border" />
          ) : (
            <p aria-hidden="true" className="type-tag px-2.5 pb-1 text-muted-foreground">
              {label}
            </p>
          )}
          <ul aria-label={label} className="flex flex-col gap-0.5">
            {items.map(entry)}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** What the switcher says before it is opened. */
export function SwitcherLabel({ shown }: { shown: ShownWorkspace }) {
  switch (shown.status) {
    case 'loading':
      return (
        <>
          <Skeleton className="h-4 w-28 bg-sidebar-accent" />
          <span className="sr-only">Loading, workspaces</span>
        </>
      );
    case 'none':
      return (
        <span className="type-h4 block truncate">
          {shown.hasOthers ? 'Choose a workspace' : 'No workspace yet'}
          <span className="sr-only">, workspaces</span>
        </span>
      );
    case 'ready':
      return (
        <>
          <span className="type-h4 block truncate">{shown.workspace.name}</span>
          <span className="type-caption block truncate text-muted-foreground">
            {ROLE_NAMES[shown.workspace.role]}
          </span>
          <span className="sr-only">, switch workspace</span>
        </>
      );
  }
}

/** Visible while it is not known who the user is, so that the page stays in its place. */
export function EmptySidebar({ isCompact }: { isCompact: boolean }) {
  return (
    <div className={cn('shrink-0 px-2.5 py-3', isCompact ? 'w-15' : 'w-60')}>
      <div className={cn('flex h-12 items-center px-2', isCompact && 'justify-center px-0')}>
        <NodewatchLogo variant="mark" width={24} />
      </div>
    </div>
  );
}

interface SidebarProps {
  shown: ShownWorkspace;
  isCompact: boolean;
  onToggle: () => void;
  onSignOut: () => void;
  isSigningOut: boolean;
  leaving: Leaving;
}

export function Sidebar({
  shown,
  isCompact,
  onToggle,
  onSignOut,
  isSigningOut,
  leaving,
}: SidebarProps) {
  const [isSwitcherOpen, setSwitcherOpen] = useState(false);
  const workspace = shown.status === 'ready' ? shown.workspace : undefined;
  const centered = isCompact && 'justify-center px-0';
  const side = isCompact ? 'right' : 'bottom';
  return (
    // Scrolls as a whole, so that every entry can be reached in a low window. Hidden labels are
    // positioned, and would make the page wider if the sidebar did not contain them.
    <header
      className={cn(
        'relative flex shrink-0 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain px-2.5 py-3 [scrollbar-width:none]',
        isCompact ? 'w-15' : 'w-60',
      )}
    >
      <WorkspaceSwitcher
        currentId={workspace?.id}
        isOpen={isSwitcherOpen}
        onOpenChange={setSwitcherOpen}
        side={side}
        onLeave={leaving.leave}
        onCloseAutoFocus={leaving.onCloseAutoFocus}
        renderLink={(props) => <InvitationsLink {...props} />}
      >
        <Hint text={workspace?.name ?? 'Workspaces'} isOn={isCompact}>
          <button
            type="button"
            title={isCompact ? undefined : workspace?.name}
            className={cn(
              'flex min-h-12 w-full shrink-0 items-center gap-3 rounded-md px-2 text-left transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent',
              centered,
            )}
          >
            <NodewatchLogo variant="mark" width={24} decorative className="shrink-0" />
            <span className={cn('min-w-0 flex-1', isCompact && 'sr-only')}>
              <SwitcherLabel shown={shown} />
            </span>
            {!isCompact && (
              <ChevronsUpDown
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            )}
          </button>
        </Hint>
      </WorkspaceSwitcher>

      {workspace && <Destinations isCompact={isCompact} workspaceId={workspace.id} />}

      <div className="mt-auto flex shrink-0 flex-col gap-0.5">
        {workspace && <Entry item={SETTINGS} isCompact={isCompact} workspaceId={workspace.id} />}
        <Popover>
          <PopoverTrigger asChild>
            <Hint text="Appearance" isOn={isCompact}>
              <button type="button" className={cn(ACTIVE_ROW, centered)}>
                <SunMoon aria-hidden="true" className={ICON} />
                <span className={cn('flex-1 truncate', isCompact && 'sr-only')}>Appearance</span>
              </button>
            </Hint>
          </PopoverTrigger>
          <PopoverContent
            side="right"
            align="end"
            aria-label="Appearance"
            className="w-80 max-w-[calc(100vw-1rem)] p-4"
          >
            <Appearance />
          </PopoverContent>
        </Popover>
        {/* In the same place in both states, so that a second click undoes the first. */}
        <Hint text="Expand the sidebar" isOn={isCompact}>
          <button
            type="button"
            aria-expanded={!isCompact}
            aria-keyshortcuts="Control+B Meta+B"
            onClick={onToggle}
            className={cn(ACTIVE_ROW, centered)}
          >
            <PanelLeft aria-hidden="true" className={ICON} />
            {isCompact ? (
              <span className="sr-only">Expand the sidebar</span>
            ) : (
              <>
                <span className="flex-1 truncate">
                  Collapse <span className="sr-only">the sidebar</span>
                </span>
                {/* Announced through the attribute above. */}
                <kbd
                  aria-hidden="true"
                  className="type-tag font-sans font-normal text-muted-foreground pointer-coarse:hidden"
                >
                  {isMac ? '⌘B' : 'Ctrl B'}
                </kbd>
              </>
            )}
          </button>
        </Hint>
        <AccountMenu side="right" onSignOut={onSignOut} leaving={leaving}>
          {(name) => (
            <Hint text="Account" isOn={isCompact}>
              <button type="button" className={cn(ACTIVE_ROW, centered)}>
                <Initials className="-ml-0.5 size-6" isBusy={isSigningOut} />
                <span className={cn('flex-1 truncate', isCompact && 'sr-only')}>
                  {isSigningOut ? 'Signing out…' : name}
                  <span className="sr-only">, account</span>
                </span>
              </button>
            </Hint>
          )}
        </AccountMenu>
      </div>
    </header>
  );
}
