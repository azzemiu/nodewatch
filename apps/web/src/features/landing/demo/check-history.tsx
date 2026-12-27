import { CheckStrip } from '@/components/shared/check-strip';
import { cn } from '@/lib/utils';
import type { Asset } from './scenario';
import { useShift } from './use-shift';

interface CheckHistoryProps {
  service: Asset;
  /** The latest checks that are visible. */
  count: number;
  className?: string;
}

/** The strip of a service. New checks push the older ones out on the left. */
export function CheckHistory({ service, count, className }: CheckHistoryProps) {
  const all = [...service.earlier, ...service.checks];
  const visible = all.slice(-count);
  const older = all.slice(-count - service.earlier.length, -count);
  const layer = useShift(visible, count);
  return (
    <div className="overflow-x-clip">
      <div ref={layer} className="relative">
        <CheckStrip checks={visible} {...(className && { className })} />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-full"
          style={{ width: `${(older.length / count) * 100}%` }}
        >
          <CheckStrip checks={older} className={cn('h-full')} />
        </div>
      </div>
    </div>
  );
}
