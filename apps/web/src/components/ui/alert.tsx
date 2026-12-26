import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5',
  {
    variants: {
      variant: {
        default: 'bg-card text-card-foreground',
        success:
          'border-status-operational-border bg-status-operational-background text-status-operational-foreground',
        warning:
          'border-status-warning-border bg-status-warning-background text-status-warning-foreground',
        destructive:
          'border-status-critical-border bg-status-critical-background text-status-critical-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

/**
 * A message within the page. Set `role="alert"` when it appears because of something that
 * just happened, so that screen readers announce it.
 */
function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div data-slot="alert-title" className={cn('col-start-2 font-medium', className)} {...props} />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn('col-start-2 grid justify-items-start gap-1', className)}
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription };
