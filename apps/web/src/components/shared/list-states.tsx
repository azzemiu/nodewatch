import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

/** As high as a few rows, so that little moves when they arrive. */
export function RowsPlaceholder({ label }: { label: string }) {
  return (
    <div role="status" className="divide-y">
      <span className="sr-only">{label}</span>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-center gap-3 px-4 py-(--density-row)">
          <Skeleton className="size-8 rounded-full" />
          <Skeleton className="h-4 w-40 max-w-1/2" />
        </div>
      ))}
    </div>
  );
}

interface OutdatedListProps {
  /** The reason, as text for users. */
  children: ReactNode;
  onRetry: () => void;
  isRetrying: boolean;
}

/** Below a list that stays although it could not be loaded again. */
export function OutdatedList({ children, onRetry, isRetrying }: OutdatedListProps) {
  return (
    <div role="status" className="type-small flex flex-wrap items-center gap-3">
      <p className="text-status-warning-foreground">This list may be out of date. {children}</p>
      <Button
        variant="outline"
        size="sm"
        className="pointer-coarse:h-11"
        isLoading={isRetrying}
        onClick={onRetry}
      >
        Try again
      </Button>
    </div>
  );
}
