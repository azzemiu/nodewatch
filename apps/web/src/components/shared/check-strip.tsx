import { XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type CheckOutcome = 'success' | 'failure' | 'missing';

export interface CheckMark {
  /** Stays the same when the check moves to the left, so that only new marks are animated. */
  id: string;
  outcome: CheckOutcome;
}

interface CheckStripProps {
  /** From the oldest to the latest. */
  checks: readonly CheckMark[];
  className?: string;
}

function describe(checks: readonly CheckMark[]): string {
  const count = (outcome: CheckOutcome) => checks.filter((c) => c.outcome === outcome).length;
  const missing = count('missing');
  return [
    `Successful checks: ${count('success')}`,
    `failed: ${count('failure')}`,
    ...(missing > 0 ? [`without a result: ${missing}`] : []),
  ].join(', ');
}

/**
 * The history of a monitor, one mark per check. Outcomes differ in shape as well as color: a
 * full mark, a short one under a cross, and a small one for a missing result. Every mark takes
 * the same share of the width, so a chart with the same checks lines up with it.
 */
export function CheckStrip({ checks, className }: CheckStripProps) {
  return (
    <div role="img" aria-label={describe(checks)} className={cn('flex h-7', className)}>
      {checks.map(({ id, outcome }) => (
        <span
          key={id}
          data-outcome={outcome}
          className="flex min-w-0 flex-1 origin-bottom flex-col items-center justify-end gap-0.5"
        >
          {outcome === 'failure' && (
            <XIcon
              aria-hidden="true"
              strokeWidth={4}
              className="size-2 shrink-0 text-status-critical"
            />
          )}
          <span
            className={cn(
              'w-[3px] rounded-full',
              outcome === 'success' && 'h-full bg-status-operational',
              outcome === 'failure' && 'h-2/5 bg-status-critical',
              outcome === 'missing' && 'h-1/5 bg-status-unknown',
            )}
          />
        </span>
      ))}
    </div>
  );
}
