import { LoadingState } from '@/components/shared/states';
import { cn } from '@/lib/utils';

/** For the guards. Appears only when the answer takes longer than a moment. */
export function SessionCheck({ className }: { className?: string }) {
  return (
    <LoadingState
      className={cn('animate-in delay-300 duration-slow fill-mode-backwards fade-in', className)}
    >
      Checking your session…
    </LoadingState>
  );
}
