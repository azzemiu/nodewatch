import { StatusBadge, type Status } from '@/components/shared/status';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import type { Incident, Person } from './scenario';
import { Swap } from './swap';

interface InitialsProps {
  person: Person | undefined;
  /** For the dense picture of the dashboard. */
  isSmall?: boolean;
}

export function Initials({ person, isSmall = false }: InitialsProps) {
  if (!person) {
    return (
      <span
        className={cn(
          'block shrink-0 rounded-full border border-dashed border-input',
          isSmall ? 'size-6' : 'size-8',
        )}
      />
    );
  }
  return (
    <Avatar size={isSmall ? 'sm' : 'default'}>
      {/* The border keeps it visible on highlighted rows. */}
      <AvatarFallback className="border bg-card">{person.initials}</AvatarFallback>
    </Avatar>
  );
}

const INCIDENT_STATUS: Record<Incident['state'], Status> = {
  Open: 'critical',
  Acknowledged: 'warning',
  Resolved: 'operational',
};

interface IncidentBadgeProps {
  state: Incident['state'];
  delay?: number;
}

export function IncidentBadge({ state, delay = 0 }: IncidentBadgeProps) {
  return (
    <Swap id={state} delay={delay} from={[0, 4]} contentClassName="flex">
      <StatusBadge status={INCIDENT_STATUS[state]}>{state}</StatusBadge>
    </Swap>
  );
}

/** A number that rolls on when it changes. */
export function Count({ value, delay = 0 }: { value: number; delay?: number }) {
  return (
    <Swap id={value} delay={delay} from={[0, 8]}>
      {value}
    </Swap>
  );
}
