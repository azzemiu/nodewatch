import type { WorkspaceResponse } from '@nodewatch/shared';
import { Check, LayoutGrid, Plus, Search } from 'lucide-react';
import { type ComponentProps, type KeyboardEvent, type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { ErrorState } from '@/components/shared/states';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { describeError } from '@/lib/describe-error';
import {
  NEW_WORKSPACE_PATH,
  ROLE_NAMES,
  WORKSPACES_PATH,
  workspacePath,
} from '@/lib/workspaces/describe-workspace';
import { useWorkspaces } from '@/lib/workspaces/use-workspaces';

/** Fewer are found faster by looking. */
const SEARCH_FROM = 9;
const ROW =
  'type-small flex min-h-9 w-full items-center gap-3 rounded-sm px-2 py-1.5 text-left transition-colors hover:bg-accent focus-visible:-outline-offset-2 pointer-coarse:min-h-11';

/** The arrow keys move between the workspaces, also from the search. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const links = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-workspace]')];
  const isTyping = event.target instanceof HTMLInputElement;
  const now = links.indexOf(event.target as HTMLElement);
  const next = {
    ArrowDown: now + 1,
    ArrowUp: now < 0 ? links.length - 1 : now - 1,
    ...(!isTyping && { Home: 0, End: links.length - 1 }),
  }[event.key];
  if (next === undefined || links.length === 0) return;
  event.preventDefault();
  links[(next + links.length) % links.length]?.focus();
}

function Entry({ workspace, isCurrent }: { workspace: WorkspaceResponse; isCurrent: boolean }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium wrap-anywhere">{workspace.name}</span>
        <span className="type-caption block text-muted-foreground">
          {ROLE_NAMES[workspace.role]}
        </span>
      </span>
      {isCurrent && <Check aria-hidden="true" className="size-4 shrink-0 text-brand" />}
    </>
  );
}

function Workspaces({
  currentId,
  onLeave,
}: {
  currentId: string | undefined;
  onLeave: () => void;
}) {
  const { data, error, isFetching, refetch } = useWorkspaces();
  const [text, setText] = useState('');
  const search = text.trim().toLowerCase();
  const found = data?.filter(({ name }) => name.toLowerCase().includes(search)) ?? [];

  if (!data) {
    return error ? (
      <ErrorState
        title="Your workspaces could not be loaded"
        onRetry={() => void refetch()}
        isRetrying={isFetching}
        className="py-6"
      >
        {describeError(error)}
      </ErrorState>
    ) : (
      <div role="status" className="flex flex-col gap-1 p-3">
        <span className="sr-only">Loading your workspaces…</span>
        <Skeleton className="h-9" />
        <Skeleton className="h-9" />
      </div>
    );
  }
  return (
    <div onKeyDown={moveFocus}>
      {data.length >= SEARCH_FROM && (
        <div className="flex items-center gap-2 border-b px-3">
          <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            aria-label="Search workspaces"
            placeholder="Search workspaces"
            value={text}
            onChange={({ target }) => setText(target.value)}
            className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
          />
        </div>
      )}
      {found.length > 0 ? (
        <ul
          aria-label="Your workspaces"
          className="max-h-[min(20rem,50dvh)] overflow-y-auto overscroll-contain p-1.5"
        >
          {found.map((workspace) => (
            <li key={workspace.id}>
              <Link
                to={workspacePath(workspace.id)}
                data-workspace=""
                aria-current={workspace.id === currentId ? 'true' : undefined}
                onClick={onLeave}
                className={ROW}
              >
                <Entry workspace={workspace} isCurrent={workspace.id === currentId} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="type-small px-3 py-4 text-muted-foreground">
          {search ? 'No workspace has this name.' : 'You are not in a workspace yet.'}
        </p>
      )}
      <p role="status" className="sr-only">
        {search && `${found.length} found`}
      </p>
      {Boolean(error) && (
        <p className="type-caption border-t px-3 py-2 text-muted-foreground">
          This list could not be updated and may be out of date.
        </p>
      )}
    </div>
  );
}

/** Starts at the current workspace, and in the search where there is one. */
function focusCurrent(event: Event): void {
  const panel = event.currentTarget as HTMLElement;
  const current = panel.querySelector<HTMLElement>('[data-workspace][aria-current]');
  if (panel.querySelector('input')) current?.scrollIntoView?.({ block: 'nearest' });
  else if (current) {
    event.preventDefault();
    current.focus();
  }
}

interface WorkspaceSwitcherProps {
  currentId: string | undefined;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  side: 'bottom' | 'right';
  /** Runs before a link opens another page. */
  onLeave?: () => void;
  onCloseAutoFocus?: ComponentProps<typeof PopoverContent>['onCloseAutoFocus'];
  /** Another link above the others. Gets their look, and what to call when it is used. */
  renderLink?: (props: { className: string; onClick: () => void }) => ReactNode;
  /** The button. */
  children: ReactNode;
}

/** Links, so that a workspace can also be opened in another tab. */
export function WorkspaceSwitcher({
  currentId,
  isOpen,
  onOpenChange,
  side,
  onLeave,
  onCloseAutoFocus,
  renderLink,
  children,
}: WorkspaceSwitcherProps) {
  const leave = () => {
    onLeave?.();
    onOpenChange(false);
  };
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        aria-label="Workspaces"
        onOpenAutoFocus={focusCurrent}
        onCloseAutoFocus={onCloseAutoFocus}
        className="w-80 max-w-[calc(100vw-1rem)] p-0"
      >
        <Workspaces currentId={currentId} onLeave={leave} />
        <div className="border-t p-1.5">
          {renderLink?.({ className: ROW, onClick: leave })}
          <Link to={NEW_WORKSPACE_PATH} onClick={leave} className={ROW}>
            <Plus aria-hidden="true" className="size-4 text-muted-foreground" />
            Create workspace
          </Link>
          <Link to={WORKSPACES_PATH} onClick={leave} className={ROW}>
            <LayoutGrid aria-hidden="true" className="size-4 text-muted-foreground" />
            All workspaces
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
