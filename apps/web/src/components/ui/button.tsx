import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';
import { Spinner } from './spinner';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,opacity,scale] ease-out not-aria-disabled:active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-default aria-disabled:opacity-60 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Primary. Use one per area.
        default: 'bg-primary text-primary-foreground hover:bg-primary-hover',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/70',
        outline: 'border bg-background hover:bg-accent hover:text-accent-foreground',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        destructive: 'bg-destructive-fill text-destructive-foreground hover:bg-destructive-hover',
        link: 'text-brand underline-offset-4 hover:underline active:scale-none',
      },
      size: {
        default: 'h-9 px-4 has-[>svg]:px-3',
        sm: 'h-8 gap-1.5 px-3 has-[>svg]:px-2.5',
        lg: 'h-10 px-6 has-[>svg]:px-4',
        // For a single icon. These need an `aria-label`.
        icon: 'size-9',
        'icon-sm': 'size-8',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

interface ButtonProps extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  /** Gives the look to the child, for example a link. `isLoading` has no effect then. */
  asChild?: boolean;
  /**
   * Shows a spinner in place of the first icon and ignores clicks. The button is not
   * `disabled`, because it would lose the keyboard focus.
   */
  isLoading?: boolean;
}

/** Does not submit forms unless `type="submit"` is set. */
function Button({
  className,
  variant,
  size,
  asChild = false,
  isLoading = false,
  onClick,
  children,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return (
      <Slot.Root data-slot="button" className={classes} onClick={onClick} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      type="button"
      data-slot="button"
      className={cn(classes, isLoading && '[&>svg:not([data-slot=spinner])]:hidden')}
      {...props}
      {...(isLoading && { 'aria-disabled': true, 'aria-busy': true })}
      onClick={(event) => {
        // Also stops the submission of a form, which starts with a click on this button.
        if (isLoading) event.preventDefault();
        else onClick?.(event);
      }}
    >
      {isLoading && <Spinner />}
      {children}
    </button>
  );
}

export { Button, buttonVariants };
