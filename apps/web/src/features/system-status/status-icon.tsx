import { CircleAlert, CircleCheck, CircleDashed, CircleX, type LucideIcon } from 'lucide-react';
import type { Tone } from './describe-check';

const ICONS: Record<Tone, { Icon: LucideIcon; color: string }> = {
  success: { Icon: CircleCheck, color: 'text-success' },
  warning: { Icon: CircleAlert, color: 'text-warning' },
  destructive: { Icon: CircleX, color: 'text-destructive' },
  neutral: { Icon: CircleDashed, color: 'text-muted-foreground' },
};

/** Always place it next to a text with the same meaning. */
export function StatusIcon({ tone, className }: { tone: Tone; className: string }) {
  const { Icon, color } = ICONS[tone];
  return <Icon aria-hidden="true" className={`shrink-0 ${color} ${className}`} />;
}
