import {
  Bell,
  Boxes,
  ChevronsUpDown,
  CircleAlert,
  CircleUser,
  Ellipsis,
  Inbox,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  SquareCheckBig,
  SunMoon,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  use,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useShortcuts } from '../shared/use-app';
import { useMedia } from '../shared/use-media';
import { type Screen, useApp } from './app';
import { Appearance } from './appearance';
import { decisionsOf } from './decisions';
import { DialogProvider, useDialog } from './dialogs';
import { MY_PROFILE } from './generate';
import { stageOf } from './model';
import { NotificationList } from './notifications';
import { Palette } from './palette';
import { Face, Kbd } from './parts';
import { WorkspaceSwitcher } from './switcher';
import { useReturnFocus } from './use-return-focus';

export const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');

interface NavItem {
  screen: Screen;
  label: string;
  Icon: LucideIcon;
}
const FOR_YOU: NavItem = { screen: 'inbox', label: 'For you', Icon: Inbox };
const NOTIFICATIONS: NavItem = { screen: 'notifications', label: 'Notifications', Icon: Bell };
const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Monitoring',
    items: [
      { screen: 'overview', label: 'Overview', Icon: LayoutDashboard },
      { screen: 'incidents', label: 'Incidents', Icon: CircleAlert },
      { screen: 'assets', label: 'Assets', Icon: Boxes },
    ],
  },
  {
    label: 'Management',
    items: [
      { screen: 'tasks', label: 'Tasks', Icon: SquareCheckBig },
      { screen: 'members', label: 'Members', Icon: Users },
    ],
  },
];
const SETTINGS: NavItem = { screen: 'settings', label: 'Settings', Icon: Settings };

/** The same numbers everywhere, so that no two places disagree. */
function useCounters(): Partial<
  Record<Screen, { count: number; text: string; isUrgent?: boolean }>
> {
  const app = useApp();
  const { workspace, unread } = app;
  const waiting = decisionsOf(app).filter(({ group }) => group !== 'watching').length;
  const active = workspace.incidents.filter((incident) => stageOf(incident) !== 'RESOLVED');
  const open = active.filter((incident) => stageOf(incident) === 'OPEN').length;
  return {
    inbox: { count: waiting, text: `${waiting} waiting` },
    notifications: { count: unread, text: `${unread} unread` },
    incidents: {
      count: active.length,
      text: `${active.length} active, ${open} without a response`,
      isUrgent: open > 0,
    },
  };
}

const LayersContext = createContext<{ openPalette: () => void }>({ openPalette: () => undefined });
export const useLayers = () => use(LayersContext);

/** The frame around all pages. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <DialogProvider>
      <Frame>{children}</Frame>
    </DialogProvider>
  );
}
function Frame({ children }: { children: ReactNode }) {
  const { hasWorkspace, may, openPage } = useApp();
  const show = useDialog();
  const isPhone = useMedia('(max-width: 47.99rem)');
  const isNarrow = useMedia('(max-width: 79.99rem)');
  const [isPaletteOpen, setPaletteOpen] = useState(false);
  const paletteFocus = useReturnFocus();
  const openPalette = () => {
    paletteFocus.remember();
    setPaletteOpen(true);
  };
  const [isSwitcherOpen, setSwitcherOpen] = useState(false);
  const [isCompact, setCompact] = useSidebar(isNarrow);
  const to = (next: Screen) => () => {
    if (hasWorkspace) openPage(next);
  };
  useShortcuts({
    'mod+k': openPalette,
    '/': openPalette,
    '?': () => show({ type: 'shortcuts' }),
    '[': () => setCompact(!isCompact),
    w: () => setSwitcherOpen(true),
    c: () => {
      if (may('tasks:write')) show({ type: 'task' });
    },
    'g y': to('inbox'),
    'g n': to('notifications'),
    'g o': to('overview'),
    'g i': to('incidents'),
    'g a': to('assets'),
    'g t': to('tasks'),
    'g m': to('members'),
    'g s': to('settings'),
  });
  const switcher = { isOpen: isSwitcherOpen, onOpenChange: setSwitcherOpen };
  return (
    <LayersContext value={{ openPalette }}>
      <a
        href="#content"
        className="sr-only z-overlay rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('content')?.focus();
        }}
      >
        Skip to the content
      </a>
      <div className="flex h-(--app-height) bg-sidebar max-md:flex-col">
        {isPhone ? (
          <PhoneBar switcher={switcher} />
        ) : (
          <Sidebar
            isCompact={isCompact}
            onToggle={() => setCompact(!isCompact)}
            switcher={switcher}
          />
        )}
        <Page isCompact={isCompact}>{children}</Page>
        {isPhone && hasWorkspace && <PhoneTabs />}
      </div>
      <Palette
        isOpen={isPaletteOpen}
        onClose={() => setPaletteOpen(false)}
        onClosed={paletteFocus.restore}
      />
    </LayersContext>
  );
}

const SIDEBAR_KEY = 'nodewatch-sidebar';
type Size = 'narrow' | 'wide';
function readSidebar(): Partial<Record<Size, boolean>> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SIDEBAR_KEY) ?? '{}');
    return typeof value === 'object' && value !== null ? value : {};
  } catch {
    return {};
  }
}
/**
 * Small windows start with the compact sidebar. A choice counts more, for windows of its size, and
 * stays for the next visit.
 */
function useSidebar(isNarrow: boolean): [boolean, (isCompact: boolean) => void] {
  const [choices, setChoices] = useState(readSidebar);
  const size: Size = isNarrow ? 'narrow' : 'wide';
  const setCompact = (isCompact: boolean) => {
    const next = { ...choices, [size]: isCompact };
    setChoices(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, JSON.stringify(next));
    } catch {
      // Without storage, the choice lasts until the page is closed.
    }
  };
  return [choices[size] ?? isNarrow, setCompact];
}

/** The page glides to its new place when the sidebar changes, and is measured only once. */
function Page({ isCompact, children }: { isCompact: boolean; children: ReactNode }) {
  const page = useRef<HTMLElement>(null);
  const left = useRef<number>(undefined);
  useLayoutEffect(() => {
    const element = page.current;
    if (!element) return;
    const next = element.offsetLeft;
    const by = (left.current ?? next) - next;
    left.current = next;
    if (!by || !element.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate([{ translate: `${by}px 0` }, { translate: '0 0' }], {
      duration: 220,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    });
  }, [isCompact]);
  return (
    <main
      ref={page}
      id="content"
      tabIndex={-1}
      className="nw-page @container/page relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background outline-none"
    >
      {children}
    </main>
  );
}

/**
 * The name of a button that shows only its icon. It stands directly around the button, inside of
 * other triggers, and passes on what they add. The button is always the same element, so that it
 * keeps the focus when the sidebar changes.
 */
function Hint({
  text,
  isOn = true,
  children,
  ...props
}: { text: ReactNode; isOn?: boolean } & ComponentProps<typeof TooltipTrigger>) {
  const [isOpen, setOpen] = useState(false);
  return (
    <Tooltip open={isOn && isOpen} onOpenChange={setOpen}>
      <TooltipTrigger
        asChild
        // After a click, the focus returns from a menu. Only the keyboard needs the name then.
        onFocus={(event) => {
          if (!event.currentTarget.matches(':focus-visible')) event.preventDefault();
        }}
        {...props}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="right" className="type-small px-2.5 py-1.5">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

const ROW =
  'nw-nav type-small relative flex w-full shrink-0 items-center gap-3 rounded-md px-2.5 text-left text-sidebar-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-foreground aria-[current]:bg-sidebar-accent aria-[current]:font-medium aria-[current]:text-foreground data-[state=open]:bg-sidebar-accent';

function NavButton({
  item: { screen, label, Icon },
  isCompact,
  onClick,
  ...props
}: { item: NavItem; isCompact: boolean } & ComponentProps<'button'>) {
  const app = useApp();
  const counter = useCounters()[screen];
  const count = counter?.count ?? 0;
  const isCurrent = app.screen === screen;
  // The hint is in here and not around this component. Around it, its own click handler would
  // arrive as a property and replace the one that opens the page.
  return (
    <Hint text={count > 0 ? `${label}, ${counter!.text}` : label} isOn={isCompact}>
      <button
        type="button"
        {...props}
        aria-current={isCurrent ? 'page' : undefined}
        onClick={onClick ?? (() => app.openPage(screen))}
        className={cn(ROW, isCompact && 'nw-nav-icon justify-center px-0')}
      >
        <Icon
          aria-hidden="true"
          className={cn('size-4.5 shrink-0', isCurrent ? 'text-brand' : 'text-muted-foreground')}
        />
        <span className={cn('flex-1 truncate', isCompact && 'sr-only')}>{label}</span>
        {count > 0 && (
          <>
            <span className="sr-only">, {counter!.text}</span>
            {isCompact ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-1 right-1.5 size-2.5 rounded-full border-2 border-sidebar',
                  counter!.isUrgent ? 'bg-status-critical' : 'bg-brand',
                )}
              />
            ) : (
              <span aria-hidden="true" className="flex items-center gap-1.5 tabular-nums">
                {counter!.isUrgent && <span className="size-1.5 rounded-full bg-status-critical" />}
                <span className="type-caption text-muted-foreground">
                  {count > 99 ? '99+' : count}
                </span>
              </span>
            )}
          </>
        )}
      </button>
    </Hint>
  );
}

interface SwitcherState {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

function Sidebar({
  isCompact,
  onToggle,
  switcher,
}: {
  isCompact: boolean;
  onToggle: () => void;
  switcher: SwitcherState;
}) {
  const { workspace, role, hasWorkspace, go, isClean, screen } = useApp();
  const { openPalette } = useLayers();
  const [isBellOpen, setBellOpen] = useState(false);
  const nav = (item: NavItem) => <NavButton key={item.screen} item={item} isCompact={isCompact} />;
  return (
    <div
      className={cn(
        'flex min-h-0 shrink-0 flex-col gap-4 overflow-hidden px-2.5 py-3',
        isCompact ? 'w-15' : 'w-60',
      )}
    >
      <WorkspaceSwitcher {...switcher} side={isCompact ? 'right' : 'bottom'}>
        <Hint text={hasWorkspace ? workspace.name : 'Workspaces'} isOn={isCompact}>
          <button
            type="button"
            title={hasWorkspace && !isCompact ? workspace.name : undefined}
            className={cn(
              'flex h-12 w-full shrink-0 items-center gap-3 rounded-md px-2 text-left transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent',
              isCompact && 'justify-center px-0',
            )}
          >
            <NodewatchLogo variant="mark" width={24} className="shrink-0" />
            <span className={cn('min-w-0 flex-1', isCompact && 'sr-only')}>
              <span className="type-h4 block truncate">
                {hasWorkspace ? workspace.name : 'No workspace yet'}
              </span>
              {hasWorkspace && (
                <span className="type-caption block text-muted-foreground">
                  {{ OWNER: 'Owner', ADMIN: 'Admin', MEMBER: 'Member', VIEWER: 'Viewer' }[role]}
                </span>
              )}
              <span className="sr-only">, switch workspace</span>
            </span>
            {!isCompact && (
              <ChevronsUpDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
            )}
          </button>
        </Hint>
      </WorkspaceSwitcher>

      {hasWorkspace && (
        <div className={cn('flex shrink-0 gap-1.5', isCompact && 'flex-col')}>
          <Hint text="Search" isOn={isCompact}>
            <button
              type="button"
              onClick={openPalette}
              className={cn(
                'type-small flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-md border bg-background px-2.5 text-muted-foreground transition-colors hover:border-input hover:text-foreground pointer-coarse:h-11',
                isCompact && 'w-full flex-none justify-center px-0',
              )}
            >
              <Search aria-hidden="true" className="size-4 shrink-0" />
              <span className={cn('flex-1 text-left', isCompact && 'sr-only')}>Search</span>
              {!isCompact && (
                <kbd className="nw-label font-sans font-normal pointer-coarse:hidden">
                  {isMac ? '⌘K' : 'Ctrl K'}
                </kbd>
              )}
            </button>
          </Hint>
          <CreateMenu side={isCompact ? 'right' : 'bottom'} isCompact={isCompact} />
        </div>
      )}

      {hasWorkspace && (
        <nav
          aria-label="Main"
          className="-mx-2.5 min-h-0 overflow-x-hidden overflow-y-auto px-2.5 [scrollbar-width:none] flex flex-col gap-4"
        >
          <div className="flex flex-col gap-0.5">
            {nav(FOR_YOU)}
            <Popover open={isBellOpen} onOpenChange={setBellOpen}>
              <PopoverTrigger asChild>
                {/* On its own page, the panel would show the same again. */}
                <NavButton
                  item={NOTIFICATIONS}
                  isCompact={isCompact}
                  onClick={(event) => {
                    if (screen === 'notifications') event.preventDefault();
                    else setBellOpen(!isBellOpen);
                  }}
                />
              </PopoverTrigger>
              <PopoverContent
                side="right"
                align="start"
                aria-label="Notifications"
                className="flex h-[min(34rem,calc(100dvh-4rem))] w-96 flex-col gap-0 p-0"
              >
                <NotificationList onDone={() => setBellOpen(false)} isPanel />
              </PopoverContent>
            </Popover>
          </div>
          {GROUPS.map(({ label, items }) => (
            <div key={label} role="group" aria-label={label} className="flex flex-col gap-0.5">
              {isCompact ? (
                <span aria-hidden="true" className="mx-2 mb-1.5 h-px bg-border" />
              ) : (
                <p aria-hidden="true" className="nw-label px-2.5 pb-1 text-muted-foreground">
                  {label}
                </p>
              )}
              {items.map(nav)}
            </div>
          ))}
        </nav>
      )}

      <div className="mt-auto flex shrink-0 flex-col gap-0.5">
        {hasWorkspace && nav(SETTINGS)}
        {isClean && (
          <Hint text="Show preview controls" isOn={isCompact}>
            <button
              type="button"
              onClick={() => go({ clean: false, replace: true })}
              className={cn(ROW, isCompact && 'justify-center px-0')}
            >
              <SlidersHorizontal aria-hidden="true" className="size-4.5 text-muted-foreground" />
              <span className={cn(isCompact && 'sr-only')}>Preview controls</span>
            </button>
          </Hint>
        )}
        {/* A whole row in the same place in both states, so that a second click undoes the first. */}
        <Hint text="Expand the sidebar" isOn={isCompact}>
          <button
            type="button"
            aria-label={isCompact ? 'Expand the sidebar' : 'Collapse the sidebar'}
            aria-expanded={!isCompact}
            onClick={onToggle}
            className={cn(ROW, isCompact && 'justify-center px-0')}
          >
            <PanelLeft aria-hidden="true" className="size-4.5 shrink-0 text-muted-foreground" />
            {!isCompact && (
              <>
                <span className="flex-1 truncate">Collapse</span>
                <kbd className="nw-label font-sans font-normal text-muted-foreground pointer-coarse:hidden">
                  [
                </kbd>
              </>
            )}
          </button>
        </Hint>
        <div className={cn('flex items-center gap-0.5', isCompact && 'flex-col-reverse')}>
          <AccountMenu>
            <Hint text="Account" isOn={isCompact}>
              <button
                type="button"
                className={cn(ROW, 'min-w-0 flex-1', isCompact && 'justify-center px-0')}
              >
                <Face person={MY_PROFILE} className="-ml-0.5 size-6" />
                <span className={cn('truncate', isCompact && 'sr-only')}>
                  {MY_PROFILE.name}
                  <span className="sr-only">, account</span>
                </span>
              </button>
            </Hint>
          </AccountMenu>
          <Popover>
            <PopoverTrigger asChild>
              <Hint text="Theme and density">
                <button
                  type="button"
                  aria-label="Theme and density"
                  className={cn(ROW, 'w-9 justify-center px-0', isCompact && 'w-full')}
                >
                  <SunMoon aria-hidden="true" className="size-4.5 text-muted-foreground" />
                </button>
              </Hint>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="start"
              aria-label="Theme and density"
              className="w-80 p-4"
            >
              <Appearance />
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </div>
  );
}

function CreateMenu({ side, isCompact }: { side: 'right' | 'bottom'; isCompact?: boolean }) {
  const { may } = useApp();
  const show = useDialog();
  if (!may('tasks:write')) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Hint text="Create">
          <button
            type="button"
            aria-label="Create"
            className={cn(
              'inline-flex size-9 shrink-0 items-center justify-center rounded-md border bg-background text-foreground transition-colors hover:border-input data-[state=open]:border-input pointer-coarse:size-11',
              isCompact && 'w-full',
            )}
          >
            <Plus aria-hidden="true" className="size-4" />
          </button>
        </Hint>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="start" className="w-52">
        <DropdownMenuItem onSelect={() => show({ type: 'task' })}>
          <SquareCheckBig aria-hidden="true" />
          Create task
          <span className="type-caption ml-auto text-muted-foreground">C</span>
        </DropdownMenuItem>
        {may('assets:manage') && (
          <DropdownMenuItem onSelect={() => show({ type: 'asset' })}>
            <Boxes aria-hidden="true" />
            Add asset
          </DropdownMenuItem>
        )}
        {may('members:manage') && (
          <DropdownMenuItem onSelect={() => show({ type: 'invite' })}>
            <UserPlus aria-hidden="true" />
            Invite member
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AccountMenu({ children }: { children: ReactNode }) {
  const { go } = useApp();
  const show = useDialog();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>
          {MY_PROFILE.name}
          <span className="type-caption block font-normal text-muted-foreground">
            {MY_PROFILE.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => go({ screen: 'account' })}>
          <CircleUser aria-hidden="true" />
          Your account
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => go({ screen: 'account' })}>
          <SunMoon aria-hidden="true" />
          Theme and density
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => show({ type: 'shortcuts' })}>
          <span aria-hidden="true" className="inline-flex size-4 justify-center">
            ?
          </span>
          Keyboard shortcuts
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => show({ type: 'unavailable', what: 'Signing out' })}>
          <LogOut aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------------------------------------------------------------------------------------------
// Phones

function PhoneBar({ switcher }: { switcher: SwitcherState }) {
  const { workspace, hasWorkspace, unread, go } = useApp();
  const { openPalette } = useLayers();
  const button =
    'relative inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-sidebar-accent';
  return (
    <header className="flex h-13 shrink-0 items-center gap-0.5 px-1.5">
      <WorkspaceSwitcher {...switcher} side="bottom">
        <button
          type="button"
          className="flex h-11 min-w-0 items-center gap-2 rounded-md px-2 hover:bg-sidebar-accent"
        >
          <NodewatchLogo variant="mark" width={22} className="shrink-0" />
          <span className="type-h4 truncate">
            {hasWorkspace ? workspace.name : 'No workspace yet'}
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="sr-only">, switch workspace</span>
        </button>
      </WorkspaceSwitcher>
      <span className="flex-1" />
      {hasWorkspace && (
        <>
          <button type="button" aria-label="Search" className={button} onClick={openPalette}>
            <Search aria-hidden="true" className="size-5" />
          </button>
          <button
            type="button"
            aria-label={`Notifications, ${unread} unread`}
            className={button}
            onClick={() => go({ screen: 'notifications' })}
          >
            <Bell aria-hidden="true" className="size-5" />
            {unread > 0 && (
              <span className="absolute top-1 right-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[0.625rem] leading-4 font-semibold text-primary-foreground tabular-nums">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>
        </>
      )}
      <AccountMenu>
        <button type="button" aria-label="Account" className={button}>
          <Face person={MY_PROFILE} className="size-7" />
        </button>
      </AccountMenu>
    </header>
  );
}

const TABS: NavItem[] = [FOR_YOU, ...GROUPS[0]!.items.slice(0, 2), GROUPS[1]!.items[0]!];
const MORE: NavItem[] = [GROUPS[0]!.items[2]!, GROUPS[1]!.items[1]!, NOTIFICATIONS, SETTINGS];
function PhoneTabs() {
  const { screen, openPage } = useApp();
  const counters = useCounters();
  const tab =
    'relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs text-muted-foreground aria-[current]:font-medium aria-[current]:text-foreground data-[state=open]:text-foreground landscape:h-11 landscape:flex-row landscape:gap-2';
  return (
    <nav
      aria-label="Main"
      className="flex shrink-0 border-t bg-background pb-[env(safe-area-inset-bottom)]"
    >
      {TABS.map(({ screen: page, label, Icon }) => {
        const counter = counters[page];
        return (
          <button
            key={page}
            type="button"
            aria-current={screen === page ? 'page' : undefined}
            onClick={() => openPage(page)}
            className={tab}
          >
            <span className="relative">
              <Icon aria-hidden="true" className={cn('size-5', screen === page && 'text-brand')} />
              {(counter?.count ?? 0) > 0 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -top-1 left-3 min-w-4 rounded-full px-1 text-center text-[0.625rem] leading-4 font-semibold text-primary-foreground tabular-nums',
                    counter!.isUrgent ? 'bg-destructive-fill' : 'bg-primary',
                  )}
                >
                  {counter!.count > 99 ? '99+' : counter!.count}
                </span>
              )}
            </span>
            <span className="max-w-full truncate">{label}</span>
            {(counter?.count ?? 0) > 0 && <span className="sr-only">, {counter!.text}</span>}
          </button>
        );
      })}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-current={MORE.some((item) => item.screen === screen) ? 'page' : undefined}
            className={tab}
          >
            <Ellipsis aria-hidden="true" className="size-5" />
            More
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" className="w-52">
          {MORE.map(({ screen: page, label, Icon }) => (
            <DropdownMenuItem key={page} onSelect={() => openPage(page)} className="h-11">
              <Icon aria-hidden="true" />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
}

// ---------------------------------------------------------------------------------------------
// Pages

/** Compact and the same on all pages: what this is, how much there is, and what to do here. */
export function PageHeader({
  title,
  text,
  views,
  actions,
  children,
}: {
  title: string;
  /** A count or a state. */
  text?: ReactNode;
  views?: ReactNode;
  actions?: ReactNode;
  /** Search and filters. */
  children?: ReactNode;
}) {
  return (
    <header className="shrink-0 border-b">
      <div className="flex min-h-14 flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 sm:px-6">
        <h1 className="nw-title">
          {title}
          {text !== undefined && (
            <span className="ml-2.5 text-sm font-normal tracking-normal text-muted-foreground tabular-nums">
              {text}
            </span>
          )}
        </h1>
        {views && (
          <div className="max-sm:order-last max-sm:w-full max-sm:overflow-x-auto">{views}</div>
        )}
        {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
      </div>
      {children && (
        <div className="nw-tools flex items-center gap-2 overflow-x-auto px-4 pt-0.5 pb-3 sm:px-6">
          {children}
        </div>
      )}
    </header>
  );
}

/**
 * A list on the left and the open item on the right. On small screens, the item replaces the
 * list, and the list keeps its place.
 */
/** Whether a list and its open item stand side by side. */
export const useIsSplit = () => useMedia('(min-width: 60rem)');

/**
 * The item beside a list when none is in the address: the first one, which then stays, although
 * the list may change its order when somebody works on it.
 */
export function useFirst<T extends { id: string }>(items: T[]): T | undefined {
  const [kept, setKept] = useState(items[0]?.id);
  const item = items.find(({ id }) => id === kept) ?? items[0];
  if (item?.id !== kept) setKept(item?.id);
  return item;
}

export function Split({
  list,
  children,
  isOpen,
  onBack,
  backLabel,
  label,
}: {
  list: ReactNode;
  children: ReactNode;
  /** Only for small screens. Wide ones always show both. */
  isOpen: boolean;
  onBack: () => void;
  backLabel: string;
  label: string;
}) {
  const isWide = useIsSplit();
  return (
    <div data-detail={(!isWide && isOpen) || undefined} className="flex min-h-0 flex-1">
      <div
        className={cn(
          'flex min-h-0 flex-col',
          isWide ? 'nw-split-list shrink-0 border-r' : 'min-w-0 flex-1',
          !isWide && isOpen && 'hidden',
        )}
      >
        {list}
      </div>
      {(isWide || isOpen) && (
        <section aria-label={label} className="@container/detail min-w-0 flex-1 overflow-y-auto">
          {/* The header of the page is hidden now, but the page still needs its title. */}
          {!isWide && <h1 className="sr-only">{backLabel}</h1>}
          {!isWide && (
            <div className="sticky top-0 z-20 border-b bg-background px-2">
              <Button variant="ghost" size="sm" onClick={onBack}>
                <span aria-hidden="true">←</span> {backLabel}
              </Button>
            </div>
          )}
          {children}
        </section>
      )}
    </div>
  );
}

/** A record beside a table. The table stays visible, and small screens get a sheet. */
export function Panel({
  title,
  onClose,
  children,
}: {
  title: string | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  const isWide = useMedia('(min-width: 75rem)');
  const { remember, restore } = useReturnFocus();
  const isPhone = useMedia('(max-width: 40rem)');
  // Stays while the sheet leaves.
  const [last, setLast] = useState<{ title: string; children: ReactNode }>();
  if (title !== undefined && (last?.children !== children || last?.title !== title)) {
    setLast({ title, children });
  }
  if (isWide) {
    if (title === undefined) return null;
    return <SidePanel key="panel" title={title} onClose={onClose} content={children} />;
  }
  return (
    <Sheet open={title !== undefined} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent
        side={isPhone ? 'bottom' : 'right'}
        onCloseAutoFocus={restore}
        onOpenAutoFocus={(event) => {
          remember();
          // The first field would be a control far down in the record.
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        className={cn(
          '@container/detail gap-0 bg-background outline-none',
          isPhone ? 'h-[90dvh] rounded-t-xl' : 'w-full sm:max-w-lg',
        )}
      >
        <SheetTitle className="sr-only">{last?.title}</SheetTitle>
        <SheetDescription className="sr-only">Details</SheetDescription>
        {last?.children}
      </SheetContent>
    </Sheet>
  );
}
function SidePanel({
  title,
  onClose,
  content,
}: {
  title: string;
  onClose: () => void;
  content: ReactNode;
}) {
  useShortcuts({ Escape: onClose });
  return (
    <aside
      aria-label={title}
      className="nw-panel @container/detail relative shrink-0 overflow-y-auto border-l"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Close details"
        title="Close (Esc)"
        className="absolute top-3 right-3 z-10"
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </Button>
      {content}
    </aside>
  );
}
export { Kbd };
