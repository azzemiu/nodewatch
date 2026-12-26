import {
  CircleCheck,
  CircleDashed,
  CirclePower,
  CircleX,
  type LucideIcon,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * How a state looks, not what it means. Features map their own states to one of these, for
 * example "Connected" to `operational`.
 */
export type Status = 'operational' | 'warning' | 'critical' | 'maintenance' | 'offline' | 'unknown';

interface Appearance {
  label: string;
  Icon: LucideIcon;
  icon: string;
  badge: string;
}

// The shapes differ too, because not everyone can tell the colors apart.
const APPEARANCE: Record<Status, Appearance> = {
  operational: {
    label: 'Operational',
    Icon: CircleCheck,
    icon: 'text-status-operational',
    badge:
      'border-status-operational-border bg-status-operational-background text-status-operational-foreground',
  },
  warning: {
    label: 'Warning',
    Icon: TriangleAlert,
    icon: 'text-status-warning',
    badge:
      'border-status-warning-border bg-status-warning-background text-status-warning-foreground',
  },
  critical: {
    label: 'Critical',
    Icon: CircleX,
    icon: 'text-status-critical',
    badge:
      'border-status-critical-border bg-status-critical-background text-status-critical-foreground',
  },
  maintenance: {
    label: 'Maintenance',
    Icon: Wrench,
    icon: 'text-status-maintenance',
    badge:
      'border-status-maintenance-border bg-status-maintenance-background text-status-maintenance-foreground',
  },
  offline: {
    label: 'Offline',
    Icon: CirclePower,
    icon: 'text-status-offline',
    badge:
      'border-status-offline-border bg-status-offline-background text-status-offline-foreground',
  },
  unknown: {
    label: 'Unknown',
    Icon: CircleDashed,
    icon: 'text-status-unknown',
    badge:
      'border-status-unknown-border bg-status-unknown-background text-status-unknown-foreground',
  },
};

export const STATUSES = Object.keys(APPEARANCE) as Status[];

/** Hidden from screen readers, so always place it next to a text with the same meaning. */
export function StatusIcon({ status, className }: { status: Status; className?: string }) {
  const { Icon, icon } = APPEARANCE[status];
  return <Icon aria-hidden="true" className={cn('size-4 shrink-0', icon, className)} />;
}

interface StatusProps {
  status: Status;
  /** A more precise text than the name of the status, such as "Connected". */
  children?: ReactNode;
  className?: string;
}

/** For rows, tables and lists. */
export function StatusIndicator({ status, children, className }: StatusProps) {
  return (
    <span
      className={cn('type-label inline-flex items-center gap-1.5 whitespace-nowrap', className)}
    >
      <StatusIcon status={status} />
      {children ?? APPEARANCE[status].label}
    </span>
  );
}

/** For headers and details, where the status should stand out. */
export function StatusBadge({ status, children, className }: StatusProps) {
  const { label, badge } = APPEARANCE[status];
  return (
    <span
      className={cn(
        'type-caption inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 font-medium whitespace-nowrap',
        badge,
        className,
      )}
    >
      <StatusIcon status={status} className="size-3" />
      {children ?? label}
    </span>
  );
}
