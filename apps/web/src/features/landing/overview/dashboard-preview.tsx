import {
  Activity as ActivityIcon,
  ChevronsUpDown,
  CircleAlert,
  Clock,
  LayoutDashboard,
  type LucideIcon,
  Server,
  SquareKanban,
  Users,
} from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { CheckStrip } from '@/components/shared/check-strip';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { cn } from '@/lib/utils';
import { CheckHistory } from '../demo/check-history';
import { Count, Initials } from '../demo/parts';
import { later } from '../demo/motion';
import { ResponseChart } from '../demo/response-chart';
import {
  type Asset,
  type Incident,
  MIRA,
  progressOf,
  type Scenario,
  scenarioAt,
  type Stage,
  type Task,
} from '../demo/scenario';
import { HealthBadge, HealthIndicator } from '../demo/service-status';
import { Swap } from '../demo/swap';
import { useMoves } from '../demo/use-moves';

/** Milliseconds after a new check until its consequences are visible. */
const CONSEQUENCE = 260;

interface PanelProps {
  title: string;
  Icon: LucideIcon;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

function Panel({ title, Icon, aside, className, children }: PanelProps) {
  return (
    <div className={cn('flex min-w-0 flex-col bg-card', className)}>
      <div className="flex h-11 shrink-0 items-center gap-2 px-4">
        <Icon className="size-4 text-muted-foreground" />
        <span className="type-label">{title}</span>
        <span className="type-caption ml-auto text-muted-foreground tabular-nums">{aside}</span>
      </div>
      {children}
    </div>
  );
}

function Sidebar({ openIncidents }: { openIncidents: number }) {
  const items = [
    { label: 'Overview', Icon: LayoutDashboard, isCurrent: true },
    { label: 'Assets', Icon: Server },
    { label: 'Incidents', Icon: CircleAlert, count: openIncidents },
    { label: 'Tasks', Icon: SquareKanban },
    { label: 'Members', Icon: Users },
  ];
  return (
    <div className="hidden w-14 shrink-0 flex-col border-r bg-sidebar p-2 text-sidebar-foreground md:flex lg:w-56">
      <div className="flex h-10 items-center gap-2.5 px-1.5">
        <NodewatchLogo variant="mark" width={26} decorative className="text-foreground" />
        <span className="type-label hidden truncate text-foreground lg:block">
          Example workspace
        </span>
        <ChevronsUpDown className="ml-auto hidden size-3.5 text-muted-foreground lg:block" />
      </div>
      <div className="mt-4 flex flex-col gap-1">
        {items.map(({ label, Icon, isCurrent, count }) => (
          <div
            key={label}
            className={cn(
              'type-small flex h-8 items-center gap-2.5 rounded-md px-3 lg:px-2',
              isCurrent && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="hidden lg:block">{label}</span>
            {count ? (
              <span
                data-move="count"
                data-enter
                className="type-caption ml-auto hidden rounded-full border border-status-critical-border bg-status-critical-background px-1.5 font-medium text-status-critical-foreground tabular-nums lg:block"
              >
                {count}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-auto flex items-center gap-2.5 p-2">
        <Initials person={MIRA} isSmall />
        <div className="hidden min-w-0 lg:block">
          <div className="type-caption truncate font-medium text-foreground">{MIRA.name}</div>
          <div className="type-caption">Admin</div>
        </div>
      </div>
    </div>
  );
}

function Figures({ scenario }: { scenario: Scenario }) {
  const services = scenario.assets.filter(({ kind }) => kind === 'Service');
  const healthy = services.filter(({ health }) => health === 'healthy').length;
  const figures = [
    { label: 'Healthy services', value: healthy, of: services.length },
    { label: 'Open incidents', value: scenario.incidents.length, isAlert: true },
    { label: 'Open tasks', value: scenario.tasks.length },
    { label: 'Monitored assets', value: services.length, of: scenario.assets.length },
  ];
  return (
    <div className="grid grid-cols-[1.2fr_1.15fr_1fr] gap-px border-b bg-border md:grid-cols-4 @max-[15rem]:grid-cols-1">
      {figures.map(({ label, value, of, isAlert }) => (
        <div
          key={label}
          data-figure={label}
          className="flex flex-col justify-between gap-1 bg-card px-2.5 py-3 last:hidden md:px-4 md:last:flex"
        >
          <span className="type-caption text-muted-foreground">{label}</span>
          <span
            className={cn(
              'type-h1 flex items-baseline whitespace-pre tabular-nums transition-colors duration-scene',
              isAlert && value > 0 && 'text-status-critical-foreground',
            )}
          >
            <Count value={value} delay={label === 'Healthy services' ? CONSEQUENCE : 0} />
            {of !== undefined && (
              <span className="type-small font-normal tracking-normal text-muted-foreground">
                {` of ${of}`}
              </span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

function PortalPanel({ portal, progress }: { portal: Asset; progress: string | undefined }) {
  const latest = portal.checks.at(-1);
  const hasFailed = latest?.outcome === 'failure';
  return (
    <div className="flex min-w-0 flex-col bg-card p-4 md:col-span-2 lg:col-span-1">
      <div className="flex items-start justify-between gap-3 @max-[15rem]:flex-col">
        <div className="min-w-0 max-w-full">
          <div className="type-h4">{portal.name}</div>
          <div className="type-mono truncate text-muted-foreground">{portal.address}</div>
        </div>
        <HealthBadge health={portal.health} delay={CONSEQUENCE} />
      </div>
      <div className="mt-4 mb-3 flex items-baseline justify-between gap-3 @max-[15rem]:flex-col @max-[15rem]:gap-0">
        <span className="type-caption whitespace-nowrap text-muted-foreground @max-[15rem]:whitespace-normal">
          Response time, ms
        </span>
        {/* While the outage is in the balance, this explains why the status does not change yet. */}
        <Swap id={progress ? (hasFailed ? 'failed' : 'passed') : 'time'} from={[0, 4]}>
          {progress ? (
            <span
              className={cn('type-label block', hasFailed && 'text-status-critical-foreground')}
            >
              {progress}
            </span>
          ) : (
            <span className="type-mono block">{`${latest?.durationMs} ms`}</span>
          )}
        </Swap>
      </div>
      <div className="pl-8">
        <div className="h-24 lg:h-28">
          <ResponseChart service={portal} />
        </div>
        <div className="mt-3">
          <CheckHistory service={portal} count={portal.checks.length} />
        </div>
        <div className="type-caption mt-2 flex justify-between text-muted-foreground tabular-nums @max-[15rem]:flex-wrap">
          <span>{portal.checks[0]?.id}</span>
          <span>One check per minute</span>
          <span>{latest?.id}</span>
        </div>
      </div>
    </div>
  );
}

function AssetsPanel({ assets }: { assets: readonly Asset[] }) {
  return (
    <Panel
      title="Assets"
      Icon={Server}
      aside={`${assets.length} registered`}
      className="hidden max-lg:order-last md:col-span-2 md:flex lg:col-span-1 lg:flex-1"
    >
      {assets.map((asset) => {
        const { name, kind, checks, owner, health } = asset;
        return (
          <div
            key={name}
            style={later(CONSEQUENCE)}
            className={cn(
              'grid h-10 grid-cols-[minmax(0,1.3fr)_6.5rem_minmax(0,1fr)_1.5rem_7.5rem] lg:max-xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_1.5rem_7.5rem] items-center gap-3 border-t px-4',
              'landing-later transition-colors duration-scene',
              health === 'down' && 'bg-status-critical-background',
            )}
          >
            <span className="type-label truncate">{name}</span>
            {/* The first column of large screens is too narrow for it at first. */}
            <span className="type-caption text-muted-foreground lg:max-xl:hidden">{kind}</span>
            {asset.earlier.length > 0 && (
              <div className="max-w-28">
                <CheckHistory service={asset} count={12} className="h-4" />
              </div>
            )}
            {/* Nothing changes here, so nothing moves. */}
            {asset.earlier.length === 0 && checks.length > 0 && (
              <CheckStrip checks={checks.slice(-12)} className="h-4 max-w-28" />
            )}
            {checks.length === 0 && (
              <span className="type-caption text-muted-foreground">No check</span>
            )}
            <Initials person={owner} isSmall />
            <HealthIndicator health={health} delay={CONSEQUENCE} />
          </div>
        );
      })}
    </Panel>
  );
}

function IncidentsPanel({ incidents }: { incidents: readonly Incident[] }) {
  return (
    <Panel title="Open incidents" Icon={CircleAlert} aside={<Count value={incidents.length} />}>
      <div className="h-[6.25rem] px-4 pb-4">
        <Swap
          id={incidents.length}
          from={[0, -8]}
          className="h-full"
          contentClassName="flex h-full"
        >
          {incidents.length === 0 && (
            <div className="type-small flex flex-1 items-center justify-center rounded-lg border border-dashed text-muted-foreground">
              No open incidents
            </div>
          )}
          {incidents.map(({ title, state, openedAt, acknowledgedAt, recoveredAt }) => (
            <div
              key={title}
              data-incident
              className={cn(
                'flex min-w-0 flex-1 flex-col justify-center gap-1 rounded-lg border px-3 transition-colors duration-scene',
                // The colors of IncidentBadge.
                state === 'Open'
                  ? 'border-status-critical-border bg-status-critical-background text-status-critical-foreground'
                  : 'border-status-warning-border bg-status-warning-background text-status-warning-foreground',
              )}
            >
              <span className="type-label truncate text-foreground">{title}</span>
              <span className="type-caption flex items-center gap-1.5">
                <CircleAlert className="size-3.5 shrink-0" />
                {acknowledgedAt ? `${state} at ${acknowledgedAt}` : `${state} since ${openedAt}`}
              </span>
              {/* The service works, and the incident is still open. Both must be visible. */}
              {recoveredAt && (
                <span className="type-caption">{`Service recovered at ${recoveredAt}`}</span>
              )}
            </div>
          ))}
        </Swap>
      </div>
    </Panel>
  );
}

function TasksPanel({ tasks }: { tasks: readonly Task[] }) {
  return (
    <Panel title="Open tasks" Icon={SquareKanban} aside={<Count value={tasks.length} />}>
      {/* High enough for the task that the incident adds. */}
      <div className="h-[10.5rem]">
        {tasks.map(({ title, state, assignee, isIncidentTask }) => (
          <div
            key={title}
            data-task
            data-move={title}
            data-enter
            // The others make room first.
            data-delay={isIncidentTask ? 120 : 0}
            className={cn(
              'flex h-14 items-center gap-3 border-t px-4',
              isIncidentTask && 'bg-accent',
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="type-label truncate">{title}</div>
              <div className="type-caption truncate text-muted-foreground">
                {`${state} · ${assignee?.name ?? 'Unassigned'}`}
              </div>
            </div>
            <Initials person={assignee} isSmall />
          </div>
        ))}
      </div>
    </Panel>
  );
}

function ActivityPanel({ activities }: { activities: Scenario['activities'] }) {
  return (
    <Panel title="Recent activity" Icon={ActivityIcon} className="hidden lg:flex lg:flex-1">
      {/* One row more than fits, so that the last one is pushed out and does not vanish. */}
      <div className="h-[calc(6*1.75rem)] overflow-hidden px-4">
        {activities.slice(0, 7).map(({ id, time, text }, index) => (
          <div
            key={id}
            data-move={`activity-${id}`}
            data-enter
            data-delay={index === 0 ? 120 : 0}
            className="type-caption flex h-7 items-center gap-3"
          >
            <span className="font-mono text-muted-foreground">{time}</span>
            <span className="truncate">{text}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

interface DashboardProps {
  stage: Stage;
}

/**
 * A picture of the planned application, built from its real design. Nothing in it can be used,
 * so place it where assistive technology does not reach it, next to a description. The container
 * around it is narrower than 15rem only with large text, for which some rows become columns.
 */
export function DashboardPreview({ stage }: DashboardProps) {
  const { incidents, tasks, ...rest } = scenarioAt(stage);
  // The dashboard lists only what still needs attention.
  const scenario = {
    ...rest,
    incidents: incidents.filter(({ state }) => state !== 'Resolved'),
    tasks: tasks.filter(({ state }) => state !== 'Done'),
  };
  const dashboard = useRef<HTMLDivElement>(null);
  useMoves(dashboard, stage);
  return (
    <div ref={dashboard} className="relative flex text-left">
      <Sidebar openIncidents={scenario.incidents.length} />
      <div className="min-w-0 flex-1">
        <div className="flex h-14 items-center gap-3 border-b px-4 @max-[15rem]:h-auto @max-[15rem]:flex-wrap @max-[15rem]:gap-y-0 @max-[15rem]:py-3">
          <NodewatchLogo variant="mark" width={24} decorative className="md:hidden" />
          <span className="type-h3">Overview</span>
          <span className="type-caption ml-auto flex items-center gap-1.5 text-muted-foreground tabular-nums">
            <Clock className="size-3.5" />
            {`Last check ${scenario.clock}`}
          </span>
        </div>
        <Figures scenario={scenario} />
        {/*
          The gaps show the background, which draws the lines between the panels. Large screens
          have two independent columns, all others one grid with the assets at the end.
        */}
        <div className="grid gap-px bg-border md:grid-cols-2 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-px">
            <PortalPanel portal={scenario.portal} progress={progressOf(scenario)} />
            <AssetsPanel assets={scenario.assets} />
          </div>
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-px">
            <IncidentsPanel incidents={scenario.incidents} />
            <TasksPanel tasks={scenario.tasks} />
            <ActivityPanel activities={scenario.activities} />
          </div>
        </div>
      </div>
    </div>
  );
}
