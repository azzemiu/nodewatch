import { LoaderCircle } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Decorative. Say in text what is loading, or use `LoadingState`. */
function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <LoaderCircle
      aria-hidden="true"
      data-slot="spinner"
      className={cn('size-4 shrink-0 animate-spin', className)}
      {...props}
    />
  );
}

export { Spinner };
