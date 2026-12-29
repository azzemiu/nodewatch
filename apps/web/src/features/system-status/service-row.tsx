import type { LucideIcon } from 'lucide-react';
import { StatusIndicator } from '@/components/shared/status';
import type { StatusText } from './describe-check';

interface ServiceRowProps {
  name: string;
  Icon: LucideIcon;
  status: StatusText;
  durationMs: number | undefined;
}

export function ServiceRow({ name, Icon, status, durationMs }: ServiceRowProps) {
  return (
    <li className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
      <div className="flex items-start gap-3">
        <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div>
          <h3 className="type-h4">{name}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{status.detail}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-[min(2rem,12vw)] text-sm sm:flex-col sm:items-end sm:pl-0">
        <StatusIndicator status={status.status}>{status.label}</StatusIndicator>
        {durationMs !== undefined && (
          <p className="type-mono whitespace-nowrap text-muted-foreground">
            <span className="sr-only">Response time </span>
            {durationMs} ms
          </p>
        )}
      </div>
    </li>
  );
}
