import { Database, ExternalLink, RefreshCw, Server } from 'lucide-react';
import { SectionHeader } from '@/components/shared/headers';
import { StatusIcon } from '@/components/shared/status';
import { Button } from '@/components/ui/button';
import { config } from '@/lib/config';
import { describeApi, describeDatabase, describeOverall } from './describe-check';
import { ServiceRow } from './service-row';
import { useSystemCheck } from './use-system-check';

const timeFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' });

function Time({ label, value, fallback }: { label: string; value?: number; fallback: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">
        {value === undefined ? (
          fallback
        ) : (
          <time dateTime={new Date(value).toISOString()}>{timeFormat.format(value)}</time>
        )}
      </dd>
    </div>
  );
}

export function SystemStatus() {
  const { check, isChecking, refresh } = useSystemCheck();
  const overall = describeOverall(check);
  const hasProblem = check !== undefined && overall.status !== 'operational';

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Overall status" className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div role="status" className="flex items-start gap-3">
            <StatusIcon status={overall.status} className="mt-0.5 size-6" />
            <div>
              <p className="type-h3">{overall.label}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{overall.detail}</p>
            </div>
          </div>
          <Button
            variant={hasProblem ? 'default' : 'outline'}
            isLoading={isChecking}
            onClick={refresh}
          >
            <RefreshCw aria-hidden="true" />
            {isChecking ? 'Checking…' : hasProblem ? 'Try again' : 'Refresh'}
          </Button>
        </div>
        <dl className="mt-5 grid gap-4 border-t pt-5 text-sm sm:grid-cols-2">
          <Time label="Last check" value={check?.checkedAt} fallback="In progress" />
          <Time
            label="Last successful check"
            value={check?.lastSuccessAt}
            fallback={check ? 'None since this page was opened' : 'In progress'}
          />
        </dl>
      </section>

      <section aria-labelledby="services">
        <SectionHeader id="services" title="Services" />
        <ul className="mt-3 divide-y rounded-xl border bg-card">
          <ServiceRow
            name="API"
            Icon={Server}
            status={describeApi(check)}
            durationMs={check?.apiDurationMs}
          />
          <ServiceRow
            name="PostgreSQL"
            Icon={Database}
            status={describeDatabase(check)}
            durationMs={check?.databaseDurationMs}
          />
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">
          Times are measured in this browser. The page checks again every 30 seconds while it is
          visible.
        </p>
      </section>

      {import.meta.env.DEV && (
        <a
          href={new URL('/docs', config.apiUrl).href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 self-start rounded-sm py-0.5 text-sm font-medium text-brand underline-offset-4 hover:underline"
        >
          API documentation
          <span className="sr-only">(opens in a new tab)</span>
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      )}
    </div>
  );
}
