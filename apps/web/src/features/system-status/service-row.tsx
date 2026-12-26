import type { LucideIcon } from 'lucide-react';
import type { StatusText } from './describe-check';
import { StatusIcon } from './status-icon';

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
          <h3 className="text-base">{name}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{status.detail}</p>
        </div>
      </div>
      <div className="flex items-center gap-4 pl-8 text-sm sm:flex-col sm:items-end sm:gap-1 sm:pl-0">
        <p className="flex items-center gap-1.5 font-medium whitespace-nowrap">
          <StatusIcon tone={status.tone} className="size-4" />
          {status.label}
        </p>
        {durationMs !== undefined && (
          <p className="whitespace-nowrap text-muted-foreground tabular-nums">
            <span className="sr-only">Response time </span>
            {durationMs} ms
          </p>
        )}
      </div>
    </li>
  );
}
