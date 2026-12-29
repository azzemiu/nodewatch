import type { ReactNode } from 'react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

// Making one takes longer than using it, and lists show many faces.
const segmenter = new Intl.Segmenter();

/** The first letter counts as people see it, also for emoji and combined signs. */
const first = (text: string) => [...segmenter.segment(text.trim())][0]?.segment ?? '';

interface FaceProps {
  person: { firstName: string; lastName: string } | undefined;
  /** In place of the letters, for example while something runs. */
  children?: ReactNode;
  className?: string;
}

/** The initials of a person. Decoration, so the name must stand next to it. */
export function Face({ person, children, className }: FaceProps) {
  return (
    <Avatar aria-hidden="true" className={cn('text-[0.6875rem]', className)}>
      <AvatarFallback className="bg-sidebar-accent text-[length:inherit] font-medium text-sidebar-accent-foreground">
        {children ?? (person && (first(person.firstName) + first(person.lastName)).toUpperCase())}
      </AvatarFallback>
    </Avatar>
  );
}
