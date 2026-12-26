import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface HeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Buttons or links. They move below the title on narrow screens. */
  actions?: ReactNode;
  className?: string;
}

const LAYOUT = 'flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between';

/** The top of a page. Contains its only `h1`. */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
  className,
}: HeaderProps & { breadcrumb?: ReactNode }) {
  return (
    <header className={cn('flex flex-col gap-3', className)}>
      {breadcrumb}
      <div className={LAYOUT}>
        <div className="min-w-0">
          <h1 className="type-h1">{title}</h1>
          {description && <p className="mt-1 text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/** The top of a section. Use `id` for the `aria-labelledby` of the section. */
export function SectionHeader({
  title,
  description,
  actions,
  id,
  className,
}: HeaderProps & { id?: string }) {
  return (
    <div className={cn(LAYOUT, className)}>
      <div className="min-w-0">
        <h2 id={id} className="type-h3">
          {title}
        </h2>
        {description && <p className="type-small mt-0.5 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
