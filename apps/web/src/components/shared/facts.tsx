import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Panel } from './app-page';

/** What is known about something, as pairs of a label and a value. Contains `Fact` only. */
export function Facts({ children }: { children: ReactNode }) {
  return (
    <Panel>
      <dl className="divide-y">{children}</dl>
    </Panel>
  );
}

interface FactProps {
  label: string;
  /** A control for the value, such as a button that copies it. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Fact({ label, action, className, children }: FactProps) {
  return (
    <div className="grid gap-0.5 px-4 py-(--density-row) sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="type-small text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'type-small min-w-0 wrap-anywhere',
          action !== undefined && 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1',
          className,
        )}
      >
        {action === undefined ? children : <span className="min-w-0">{children}</span>}
        {action}
      </dd>
    </div>
  );
}
