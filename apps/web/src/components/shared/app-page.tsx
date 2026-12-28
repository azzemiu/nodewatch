import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface AppPageProps {
  title: ReactNode;
  /** One short line, such as the role of the user. */
  description?: ReactNode;
  /** Buttons or links. They move below the title on narrow screens. */
  actions?: ReactNode;
  /** For a single task, such as a form. */
  isNarrow?: boolean;
  children: ReactNode;
}

/** A page of the application: its only `h1`, what can be done, and the content below. */
export function AppPage({ title, description, actions, isNarrow, children }: AppPageProps) {
  return (
    <>
      <header className="border-b px-4 py-4 sm:px-8">
        <div
          className={cn(
            'mx-auto flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
            isNarrow ? 'max-w-xl' : 'max-w-4xl',
          )}
        >
          <div className="min-w-0">
            <h1 className="type-page wrap-anywhere">{title}</h1>
            {description && (
              <p className="type-small mt-0.5 wrap-anywhere text-muted-foreground">{description}</p>
            )}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
        </div>
      </header>
      <div className="px-4 pt-(--density-gap) pb-12 sm:px-8">
        <div
          className={cn(
            'mx-auto flex w-full flex-col gap-(--density-gap)',
            isNarrow ? 'max-w-xl' : 'max-w-4xl',
          )}
        >
          {children}
        </div>
      </div>
    </>
  );
}

/** The only kind of box in the application. Never put one inside of another. */
export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-xl border bg-card', className)}>{children}</div>;
}

/** Stands where the page will be. The frame around it is already there. */
export function PagePlaceholder({ label }: { label: string }) {
  return (
    <div role="status" className="px-4 py-5 sm:px-8">
      <span className="sr-only">{label}</span>
      {/* Appears only when the answer takes longer than a moment. */}
      <div className="mx-auto flex max-w-4xl animate-in flex-col gap-6 delay-200 duration-slow fill-mode-backwards fade-in">
        <Skeleton className="h-7 w-48 max-w-full" />
        <Skeleton className="h-40" />
        <Skeleton className="h-24" />
      </div>
    </div>
  );
}
