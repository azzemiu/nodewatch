import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Announce the loading itself with one `role="status"` for the whole area. */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn('animate-pulse rounded-md bg-muted', className)}
      {...props}
    />
  );
}

export { Skeleton };
