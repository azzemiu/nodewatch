import type { ReactNode } from 'react';
import { SectionHeader } from '@/components/shared/headers';

interface SectionProps {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}

export function Section({ id, title, description, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-14 border-t pt-8">
      <SectionHeader id={`${id}-title`} title={title} description={description} className="mb-5" />
      <div className="flex flex-col gap-6">{children}</div>
    </section>
  );
}

export function Example({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="type-caption mb-2 text-muted-foreground">{title}</h3>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}
