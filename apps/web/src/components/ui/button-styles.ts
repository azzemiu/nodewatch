const BASE =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors aria-disabled:cursor-default aria-disabled:opacity-60';

const VARIANTS = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
  outline: 'border bg-surface text-foreground hover:bg-surface-muted',
};

/** Classes for buttons, and for links that look like buttons. */
export function buttonStyles(variant: keyof typeof VARIANTS = 'primary'): string {
  return `${BASE} ${VARIANTS[variant]}`;
}
