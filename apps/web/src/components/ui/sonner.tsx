import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react';
import type * as React from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { Spinner } from './spinner';

const STYLE = {
  '--normal-bg': 'var(--popover)',
  '--normal-text': 'var(--popover-foreground)',
  '--normal-border': 'var(--border)',
  '--border-radius': 'var(--radius-lg)',
} as React.CSSProperties;

/**
 * Shows the messages of `toast` from "sonner". Render it once in a layout. The design tokens
 * set the colors, so it needs no information about the theme.
 */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      style={STYLE}
      icons={{
        success: <CircleCheck aria-hidden="true" className="size-4 text-status-operational" />,
        info: <Info aria-hidden="true" className="size-4 text-brand" />,
        warning: <TriangleAlert aria-hidden="true" className="size-4 text-status-warning" />,
        error: <CircleX aria-hidden="true" className="size-4 text-status-critical" />,
        loading: <Spinner />,
      }}
      toastOptions={{
        classNames: {
          toast: 'font-sans! shadow-md!',
          description: 'text-muted-foreground!',
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
