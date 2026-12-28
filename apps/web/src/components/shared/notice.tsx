import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface NoticeProps {
  title: string;
  children: ReactNode;
  /** For problems that the user must not miss. */
  isUrgent?: boolean;
  onRetry?: () => void;
  isRetrying?: boolean;
}

/** A line above a page that stays usable. */
export function Notice({ title, children, isUrgent, onRetry, isRetrying = false }: NoticeProps) {
  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      className={cn(
        'type-small flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2.5 sm:px-8',
        isUrgent
          ? 'border-status-critical-border bg-status-critical-background text-status-critical-foreground'
          : 'border-status-warning-border bg-status-warning-background text-status-warning-foreground',
      )}
    >
      <p className="min-w-0 flex-1 basis-60">
        <strong className="font-medium">{title}.</strong> {children}
      </p>
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          className="text-foreground pointer-coarse:h-11"
          isLoading={isRetrying}
          onClick={onRetry}
        >
          Try again
        </Button>
      )}
    </div>
  );
}
