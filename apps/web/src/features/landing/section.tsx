import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SectionProps {
  id: string;
  title: ReactNode;
  children: ReactNode;
  /** Explains the title. One short paragraph. */
  text: ReactNode;
  className?: string;
  /** The text below the title instead of beside it, for a long title. */
  isStacked?: boolean;
}

/** A part of the page that a link can lead to. */
export function Section({ id, title, text, className, isStacked, children }: SectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      className={cn('landing-section outline-none', className)}
    >
      <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28 lg:px-8 xl:py-32">
        <div
          className={cn(
            'grid gap-x-12 gap-y-5',
            !isStacked && 'lg:grid-cols-[1fr_23rem] lg:items-end',
          )}
        >
          <h2
            id={`${id}-title`}
            className={cn('landing-title', isStacked ? 'max-w-[24ch]' : 'max-w-[17ch]')}
          >
            {title}
          </h2>
          <p className="max-w-xl text-[1.0625rem] leading-7 text-pretty text-muted-foreground">
            {text}
          </p>
        </div>
        {children}
      </div>
    </section>
  );
}
