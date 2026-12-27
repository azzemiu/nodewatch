import { CircleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

/*
 * What an area shows in place of its content. MessageScreen does the same for whole pages.
 */

const LAYOUT = 'flex flex-col items-center justify-center gap-2 px-6 py-10 text-center';

/** Say what is loading. For areas with a known layout, `Skeleton` shows it earlier. */
export function LoadingState({
  children = 'Loading…',
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" className={cn(LAYOUT, className)}>
      <Spinner className="size-5 text-muted-foreground" />
      <p className="type-small text-muted-foreground">{children}</p>
    </div>
  );
}

interface EmptyStateProps {
  Icon?: LucideIcon;
  title: string;
  /** Why there is nothing, or what will appear here. */
  children?: ReactNode;
  /** Usually one button that leads on. */
  action?: ReactNode;
  className?: string;
}

/** For lists without entries. A failed request is not empty, so it needs `ErrorState`. */
export function EmptyState({ Icon, title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cn(LAYOUT, className)}>
      {Icon && <Icon aria-hidden="true" className="mb-1 size-6 text-muted-foreground" />}
      <p className="type-h4">{title}</p>
      {children && <div className="type-small max-w-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  /** Text for users, for example from `describeError`. */
  children?: ReactNode;
  onRetry?: () => void;
  isRetrying?: boolean;
  className?: string;
}

export function ErrorState({
  title = 'This could not be loaded',
  children,
  onRetry,
  isRetrying = false,
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cn(LAYOUT, className)}>
      <CircleAlert aria-hidden="true" className="mb-1 size-6 text-destructive" />
      <p className="type-h4">{title}</p>
      {children && <div className="type-small max-w-sm text-muted-foreground">{children}</div>}
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          className="mt-3 pointer-coarse:h-11"
          isLoading={isRetrying}
          onClick={onRetry}
        >
          Try again
        </Button>
      )}
    </div>
  );
}
