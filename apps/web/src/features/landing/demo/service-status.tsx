import { StatusBadge, StatusIndicator, type Status } from '@/components/shared/status';
import { cn } from '@/lib/utils';
import type { Health } from './scenario';
import { Swap } from './swap';

const APPEARANCE: Record<Health, { status: Status; label: string }> = {
  healthy: { status: 'operational', label: 'Healthy' },
  down: { status: 'critical', label: 'Down' },
  unknown: { status: 'unknown', label: 'Unknown' },
  'not-monitored': { status: 'unknown', label: 'Not monitored' },
};

interface HealthProps {
  health: Health;
  /** Milliseconds until a change is visible, for example until its cause has arrived. */
  delay?: number;
}

export function HealthBadge({ health, delay = 0 }: HealthProps) {
  const { status, label } = APPEARANCE[health];
  return (
    <Swap id={health} delay={delay} from={[0, 4]} contentClassName="flex">
      <StatusBadge status={status}>{label}</StatusBadge>
    </Swap>
  );
}

export function HealthIndicator({ health, delay = 0 }: HealthProps) {
  const { status, label } = APPEARANCE[health];
  return (
    <Swap id={health} delay={delay} from={[0, 4]} contentClassName="flex">
      <StatusIndicator
        status={status}
        // Large text can need two lines on a phone.
        className={cn(
          'max-sm:whitespace-normal',
          health === 'not-monitored' && 'font-normal text-muted-foreground',
        )}
      >
        {label}
      </StatusIndicator>
    </Swap>
  );
}
