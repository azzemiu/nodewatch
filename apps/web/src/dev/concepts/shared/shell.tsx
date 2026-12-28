import { Plus, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { DialogProvider, useDialog } from './dialogs';
import type { Workspace } from './model';
import { Palette } from './palette';
import { type Screen, useApp, useShortcuts } from './use-app';
import { useMedia } from './use-media';

/** Opens the command palette and the workspace menu, also with the keyboard. */
export interface Layers {
  openPalette: () => void;
  isSwitcherOpen: boolean;
  setSwitcherOpen: (isOpen: boolean) => void;
}

export function ConceptFrame({ children }: { children: (layers: Layers) => ReactNode }) {
  return (
    <DialogProvider>
      <FrameContent>{children}</FrameContent>
    </DialogProvider>
  );
}
function FrameContent({ children }: { children: (layers: Layers) => ReactNode }) {
  const [isPaletteOpen, setPaletteOpen] = useState(false);
  const [isSwitcherOpen, setSwitcherOpen] = useState(false);
  const { go, canWork, hasWorkspace } = useApp();
  const show = useDialog();
  const to = (screen: Screen) => () => {
    if (hasWorkspace) go({ screen });
  };
  useShortcuts({
    'mod+k': () => setPaletteOpen(true),
    '/': () => setPaletteOpen(true),
    '?': () => show({ type: 'shortcuts' }),
    w: () => setSwitcherOpen(true),
    c: () => {
      if (canWork && hasWorkspace) show({ type: 'task' });
    },
    'g o': to('overview'),
    'g a': to('assets'),
    'g i': to('incidents'),
    'g t': to('tasks'),
    'g m': to('members'),
    'g s': to('settings'),
  });
  return (
    <>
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
      {children({ openPalette: () => setPaletteOpen(true), isSwitcherOpen, setSwitcherOpen })}
      <Palette isOpen={isPaletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  );
}

/** All workspaces. Each concept shows something else about them. */
export function WorkspaceMenu({
  layers,
  children,
  renderWorkspace,
  side = 'bottom',
  className,
  itemClassName,
}: {
  layers: Layers;
  children: ReactNode;
  renderWorkspace: (workspace: Workspace, isOpen: boolean) => ReactNode;
  side?: 'bottom' | 'right';
  className?: string;
  itemClassName?: string;
}) {
  const { workspaces, workspace, screen, go } = useApp();
  return (
    <DropdownMenu open={layers.isSwitcherOpen} onOpenChange={layers.setSwitcherOpen}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side={side}
        className={cn('w-80 max-w-[calc(100vw-1rem)]', className)}
      >
        {workspaces.map((entry) => (
          <DropdownMenuItem
            key={entry.id}
            aria-current={entry.id === workspace.id || undefined}
            onSelect={() =>
              go({ screen: screen === 'new-workspace' ? 'overview' : screen, ws: entry.id })
            }
            className={cn('items-start py-2', itemClassName)}
          >
            {renderWorkspace(entry, entry.id === workspace.id)}
          </DropdownMenuItem>
        ))}
        {workspaces.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem onSelect={() => go({ screen: 'new-workspace' })}>
          <Plus aria-hidden="true" />
          Create a workspace
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A record beside the content on wide screens and above it on small ones. */
export function DetailPanel({
  title,
  onClose,
  children,
  wide = '(min-width: 80rem)',
  className,
}: {
  title: string | undefined;
  onClose: () => void;
  children: ReactNode;
  wide?: string;
  className?: string;
}) {
  const isWide = useMedia(wide);
  const isPhone = useMedia('(max-width: 40rem)');
  // Stays while the panel leaves.
  const [last, setLast] = useState<{ title: string; children: ReactNode }>();
  if (title !== undefined && (!last || last.children !== children || last.title !== title)) {
    setLast({ title, children });
  }
  if (isWide) {
    if (title === undefined) return null;
    return (
      <aside aria-label={title} className={cn('detail-panel relative overflow-y-auto', className)}>
        <PanelClose onClose={onClose} />
        {children}
      </aside>
    );
  }
  return (
    <Sheet open={title !== undefined} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent
        side={isPhone ? 'bottom' : 'right'}
        onOpenAutoFocus={(event) => {
          // The first field would be a menu far down in the record.
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        className={cn(
          'gap-0 p-5 outline-none',
          isPhone ? 'max-h-[88dvh] rounded-t-xl pb-8' : 'w-full sm:max-w-md',
        )}
      >
        <SheetTitle className="sr-only">{last?.title}</SheetTitle>
        <SheetDescription className="sr-only">Details</SheetDescription>
        {last?.children}
      </SheetContent>
    </Sheet>
  );
}

function PanelClose({ onClose }: { onClose: () => void }) {
  useShortcuts({ Escape: onClose });
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Close details"
      className="absolute top-3 right-3 z-10"
      onClick={onClose}
    >
      <X aria-hidden="true" />
    </Button>
  );
}
