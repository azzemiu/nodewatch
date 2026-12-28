import { ChevronDown, Ellipsis, Mail } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useDialog } from './dialogs';
import { PersonMenu, RoleMenu, TaskStateMenu, useCanEditMember, workOf } from './menus';
import {
  activeIncident,
  type Asset,
  availability,
  dayOf,
  describeHealth,
  dueLabel,
  duration,
  FAILURES_TO_CONFIRM,
  healthAt,
  type Incident,
  KINDS,
  type Member,
  moment,
  monthYear,
  phaseOf,
  recoveredAt,
  roleLabel,
  type Task,
  TASK_KIND_LABEL,
  TASK_STATES,
} from './model';
import { Face, HealthIcon, HealthText, PhaseText, ResponseChart, TaskIcon } from './parts';
import { useApp } from './use-app';

/** What is known about one thing. The concepts decide where a record appears and what leads. */

export function Facts({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <dl
      className={cn(
        'type-small grid grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 [&>dd]:flex [&>dd]:min-h-8 [&>dd]:min-w-0 [&>dd]:items-center [&>dt]:flex [&>dt]:min-h-8 [&>dt]:items-center [&>dt]:text-muted-foreground',
        className,
      )}
    >
      {children}
    </dl>
  );
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="type-label mb-1.5">{title}</h3>
      {children}
    </section>
  );
}
/** A value that opens a menu. Looks like text until somebody points at it. */
function ValueButton({ children, ...props }: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      {...props}
      className="-ml-2 inline-flex min-h-8 max-w-full items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-accent data-[state=open]:bg-accent pointer-coarse:min-h-11"
    >
      {children}
      <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
}
const LINK =
  'type-small flex min-h-9 w-full items-center gap-2 rounded-md px-2 -mx-2 text-left transition-colors hover:bg-accent pointer-coarse:min-h-11';

function TaskLink({ task }: { task: Task }) {
  const { go, personOf } = useApp();
  return (
    <button type="button" className={LINK} onClick={() => go({ screen: 'tasks', item: task.id })}>
      <TaskIcon state={task.state} />
      <span className="min-w-0 flex-1 truncate">{task.title}</span>
      <Face person={personOf(task.assigneeId)} className="size-5" />
    </button>
  );
}

export function IncidentAction({
  incident,
  size = 'sm',
  hasReason,
}: {
  incident: Incident;
  size?: 'sm' | 'default';
  /** Explains why there is no button. */
  hasReason?: boolean;
}) {
  const { workspace, minute, canWork, change } = useApp();
  const show = useDialog();
  const asset = workspace.assets.find(({ id }) => id === incident.assetId);
  if (!asset) return null;
  const phase = phaseOf(incident, asset, minute);
  const reason = (text: string) =>
    hasReason ? <p className="type-small text-muted-foreground">{text}</p> : null;
  if (phase === 'resolved') return null;
  if (!canWork) return reason('Viewers can follow an incident, but not respond to it.');
  if (phase === 'working') {
    return reason('Two successful checks in a row confirm the recovery. Then it can be resolved.');
  }
  return phase === 'open' ? (
    <Button
      size={size}
      onClick={() =>
        change({ type: 'acknowledge', incidentId: incident.id }, `${asset.name} acknowledged`)
      }
    >
      Acknowledge
    </Button>
  ) : (
    <Button size={size} onClick={() => show({ type: 'resolve', incidentId: incident.id })}>
      Resolve
    </Button>
  );
}

export function AssetRecord({ asset, hasTitle = true }: { asset: Asset; hasTitle?: boolean }) {
  const { workspace, minute, canManage, personOf, change, go } = useApp();
  const health = healthAt(asset, minute);
  const owner = personOf(asset.ownerId);
  const active = activeIncident(workspace, asset.id, minute);
  const tasks = workspace.tasks.filter(
    ({ assetId, state }) => assetId === asset.id && state !== 'DONE',
  );
  const past = workspace.incidents.filter(
    ({ assetId, resolved }) => assetId === asset.id && resolved,
  );
  const available = availability(asset, minute);
  return (
    <div className="flex flex-col gap-6">
      {hasTitle && (
        <header className="pr-10">
          <h2 className="type-h3 text-balance">{asset.name}</h2>
          <p className="type-small mt-1 flex items-center gap-2">
            <HealthText health={health} />
            {asset.monitor && health !== 'NONE' && (
              <span className="text-muted-foreground tabular-nums">
                {describeHealth(asset, minute)}
              </span>
            )}
          </p>
        </header>
      )}
      {active && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-y py-3">
          <button
            type="button"
            className="type-small rounded-sm text-left underline-offset-4 hover:underline"
            onClick={() => go({ screen: 'incidents', item: active.id })}
          >
            <PhaseText phase={phaseOf(active, asset, minute)} className="font-medium" />
            <span className="block text-muted-foreground">
              Since {moment(active.openedAt)}, {duration(minute - active.openedAt)}
            </span>
          </button>
          <IncidentAction incident={active} />
        </div>
      )}
      {asset.monitor &&
        (asset.monitor.since > minute ? (
          <p className="type-small text-muted-foreground">
            The first check runs within a minute. Its result appears here.
          </p>
        ) : (
          <ResponseChart asset={asset} minute={minute} span={180} />
        ))}
      <Facts>
        <dt>Kind</dt>
        <dd>{KINDS[asset.kind].one}</dd>
        <dt>Address</dt>
        <dd className="wrap-anywhere">{asset.address}</dd>
        <dt>Owner</dt>
        <dd>
          {canManage ? (
            <PersonMenu
              label="Owner"
              none="No owner"
              value={asset.ownerId}
              onChange={(personId, name) =>
                change({ type: 'set-owner', assetId: asset.id, personId }, `Owner is now ${name}`)
              }
            >
              <ValueButton>
                <Face person={owner} className="size-5" />
                <span className="truncate">{owner?.name ?? 'No owner'}</span>
              </ValueButton>
            </PersonMenu>
          ) : (
            (owner?.name ?? 'No owner')
          )}
        </dd>
        {asset.monitor && (
          <>
            <dt>Check</dt>
            <dd>Every 60 s, expects 200 within 5 s</dd>
            <dt>Last 24 hours</dt>
            <dd className="tabular-nums">
              {available === undefined
                ? 'No results yet'
                : `${available.toFixed(1)}% of checks succeeded`}
            </dd>
          </>
        )}
      </Facts>
      {tasks.length > 0 && (
        <Section title="Open tasks">
          {tasks.map((task) => (
            <TaskLink key={task.id} task={task} />
          ))}
        </Section>
      )}
      {past.length > 0 && (
        <Section title="Earlier incidents">
          <ul className="flex flex-col gap-3">
            {past.map((incident) => (
              <li key={incident.id} className="type-small">
                <span className="text-muted-foreground tabular-nums">
                  {moment(incident.openedAt)}
                </span>
                <span className="block text-pretty">{incident.resolved?.outcome}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {!asset.monitor && asset.kind !== 'SERVICE' && (
        <p className="type-small text-muted-foreground">
          Only services are checked. This entry records where the{' '}
          {KINDS[asset.kind].one.toLowerCase()} is and who looks after it.
        </p>
      )}
    </div>
  );
}

/** What has happened in an incident, and how long each part took. */
export function IncidentSteps({ incident, asset }: { incident: Incident; asset: Asset }) {
  const { minute, personOf } = useApp();
  const { openedAt, acknowledged, resolved } = incident;
  const recovered = recoveredAt(incident, asset, minute);
  const after = (at: number) => `after ${duration(at - openedAt)}`;
  const steps = [
    { title: 'Opened', at: openedAt, text: `${FAILURES_TO_CONFIRM} failed checks in a row` },
    {
      title: 'Acknowledged',
      at: acknowledged?.at,
      text: acknowledged
        ? `${personOf(acknowledged.by)?.name ?? 'A former member'}, ${after(acknowledged.at)}`
        : 'Nobody works on it yet',
    },
    {
      title: 'Recovered',
      at: recovered,
      text: recovered === undefined ? 'Needs 2 successful checks' : after(recovered),
    },
    {
      title: 'Resolved',
      at: resolved?.at,
      text: resolved
        ? `${personOf(resolved.by)?.name ?? 'A former member'}, ${after(resolved.at)}`
        : 'Needs a written outcome',
    },
  ];
  return (
    <ol className="type-small">
      {steps.map(({ title, at, text }, index) => (
        <li key={title} className="relative grid grid-cols-[1rem_1fr_auto] gap-x-3 pb-4 last:pb-0">
          {index < steps.length - 1 && (
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-4 bottom-0 left-[0.4375rem] w-0.5',
                steps[index + 1]?.at === undefined ? 'bg-border' : 'bg-foreground',
              )}
            />
          )}
          <span
            aria-hidden="true"
            className={cn(
              'mt-1 ml-0.5 size-3 rounded-full border-2',
              at === undefined ? 'border-input bg-background' : 'border-foreground bg-foreground',
            )}
          />
          <span>
            <span className={cn('font-medium', at === undefined && 'text-muted-foreground')}>
              {title}
            </span>
            <span className="block text-muted-foreground">{text}</span>
          </span>
          <span className="text-muted-foreground tabular-nums">
            {at === undefined ? 'Not yet' : moment(at)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function IncidentRecord({
  incident,
  hasTitle = true,
}: {
  incident: Incident;
  hasTitle?: boolean;
}) {
  const { workspace, minute, go } = useApp();
  const asset = workspace.assets.find(({ id }) => id === incident.assetId);
  if (!asset) return null;
  const tasks = workspace.tasks.filter(({ incidentId }) => incidentId === incident.id);
  const isRecent = incident.openedAt > minute - 1440;
  return (
    <div className="flex flex-col gap-6">
      {hasTitle && (
        <header className="flex flex-col items-start gap-3 pr-10">
          <div>
            <h2 className="type-h3">{asset.name}</h2>
            <PhaseText
              phase={phaseOf(incident, asset, minute)}
              className="type-small mt-1 text-muted-foreground"
            />
          </div>
          <IncidentAction incident={incident} hasReason />
        </header>
      )}
      {incident.resolved && (
        <Section title="Outcome">
          <p className="type-body text-pretty">{incident.resolved.outcome}</p>
        </Section>
      )}
      <IncidentSteps incident={incident} asset={asset} />
      {isRecent && (
        <ResponseChart
          asset={asset}
          minute={incident.resolved?.at ?? minute}
          span={incident.openedAt < minute - 170 ? 240 : 120}
        />
      )}
      {tasks.length > 0 && (
        <Section title="Tasks">
          {tasks.map((task) => (
            <TaskLink key={task.id} task={task} />
          ))}
        </Section>
      )}
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => go({ screen: 'assets', item: asset.id })}
      >
        Open {asset.name}
      </Button>
    </div>
  );
}

export function DueMenu({ task, children }: { task: Task; children: ReactNode }) {
  const { change } = useApp();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {[0, 1, 2, 3, 4, 7, undefined].map((dueIn) => (
          <DropdownMenuItem
            key={dueIn ?? 'none'}
            disabled={task.dueIn === dueIn}
            onSelect={() =>
              change({ type: 'set-due', taskId: task.id, dueIn }, `${dueLabel(dueIn)}`)
            }
          >
            {dueIn === undefined
              ? 'No date'
              : `${dueIn === 0 ? 'Today' : dueIn === 1 ? 'Tomorrow' : dayOf(dueIn).weekday}, ${dayOf(dueIn).date}`}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TaskRecord({ task, hasTitle = true }: { task: Task; hasTitle?: boolean }) {
  const { workspace, minute, personOf, canWork, change, go } = useApp();
  const assignee = personOf(task.assigneeId);
  const asset = workspace.assets.find(({ id }) => id === task.assetId);
  const incident = workspace.incidents.find(({ id }) => id === task.incidentId);
  const state = TASK_STATES.find(({ id }) => id === task.state)?.label;
  const isLate = task.state !== 'DONE' && (task.dueIn ?? 0) < 0;
  return (
    <div className="flex flex-col gap-6">
      {hasTitle && <h2 className="type-h3 pr-10 text-balance">{task.title}</h2>}
      <Facts>
        <dt>State</dt>
        <dd>
          {canWork ? (
            <TaskStateMenu task={task}>
              <ValueButton>
                <TaskIcon state={task.state} />
                {state}
              </ValueButton>
            </TaskStateMenu>
          ) : (
            state
          )}
        </dd>
        <dt>Assignee</dt>
        <dd>
          {canWork ? (
            <PersonMenu
              label="Assign to"
              value={task.assigneeId}
              onChange={(personId, name) =>
                change({ type: 'assign', taskId: task.id, personId }, `Assigned to ${name}`)
              }
            >
              <ValueButton>
                <Face person={assignee} className="size-5" />
                <span className="truncate">{assignee?.name ?? 'Unassigned'}</span>
              </ValueButton>
            </PersonMenu>
          ) : (
            (assignee?.name ?? 'Unassigned')
          )}
        </dd>
        <dt>Due</dt>
        <dd className={cn(isLate && 'text-destructive')}>
          {canWork ? (
            <DueMenu task={task}>
              <ValueButton>{dueLabel(task.dueIn)}</ValueButton>
            </DueMenu>
          ) : (
            dueLabel(task.dueIn)
          )}
        </dd>
        <dt>Kind</dt>
        <dd>{TASK_KIND_LABEL[task.kind]}</dd>
      </Facts>
      {asset && (
        <Section title="Belongs to">
          <button
            type="button"
            className={LINK}
            onClick={() => go({ screen: 'assets', item: asset.id })}
          >
            <HealthIcon health={healthAt(asset, minute)} />
            <span className="flex-1 truncate">{asset.name}</span>
            <span className="text-muted-foreground tabular-nums">
              {describeHealth(asset, minute)}
            </span>
          </button>
          {incident && (
            <button
              type="button"
              className={LINK}
              onClick={() => go({ screen: 'incidents', item: incident.id })}
            >
              <PhaseText phase={phaseOf(incident, asset, minute)} className="flex-1" />
              <span className="text-muted-foreground tabular-nums">
                {moment(incident.openedAt)}
              </span>
            </button>
          )}
        </Section>
      )}
    </div>
  );
}

export function MemberRecord({ member, hasTitle = true }: { member: Member; hasTitle?: boolean }) {
  const { workspace, minute, me, canManage, go } = useApp();
  const show = useDialog();
  const canEdit = useCanEditMember()(member);
  const tasks = workOf(workspace.tasks, member.id);
  const assets = workspace.assets.filter(({ ownerId }) => ownerId === member.id);
  return (
    <div className="flex flex-col gap-6">
      {hasTitle && (
        <header className="flex items-center gap-3 pr-10">
          <Face person={member} className="size-11 text-sm" />
          <div className="min-w-0">
            <h2 className="type-h3 truncate">{member.name}</h2>
            {(canManage || member.id === me.id) && (
              <p className="type-small wrap-anywhere text-muted-foreground">{member.email}</p>
            )}
          </div>
        </header>
      )}
      <Facts>
        <dt>Role</dt>
        <dd>
          {canEdit ? (
            <RoleMenu member={member}>
              <ValueButton>{roleLabel(member.role)}</ValueButton>
            </RoleMenu>
          ) : (
            <>
              {roleLabel(member.role)}
              {member.id === me.id && <span className="ml-1 text-muted-foreground">(you)</span>}
            </>
          )}
        </dd>
        <dt>Member since</dt>
        <dd>{monthYear(member.joinedAt)}</dd>
      </Facts>
      {member.role === 'VIEWER' ? (
        <p className="type-small text-muted-foreground">
          Viewers see everything and receive no work.
        </p>
      ) : (
        <>
          <Section title={`Open tasks (${tasks.length})`}>
            {tasks.map((task) => (
              <TaskLink key={task.id} task={task} />
            ))}
            {tasks.length === 0 && <p className="type-small text-muted-foreground">None.</p>}
          </Section>
          <Section title={`Looks after (${assets.length})`}>
            {assets.map((asset) => (
              <button
                key={asset.id}
                type="button"
                className={LINK}
                onClick={() => go({ screen: 'assets', item: asset.id })}
              >
                <HealthIcon health={healthAt(asset, minute)} isQuiet />
                <span className="flex-1 truncate">{asset.name}</span>
                <span className="text-muted-foreground tabular-nums">
                  {describeHealth(asset, minute)}
                </span>
              </button>
            ))}
            {assets.length === 0 && <p className="type-small text-muted-foreground">Nothing.</p>}
          </Section>
        </>
      )}
      {canEdit && (
        <Button
          variant="outline"
          size="sm"
          className="self-start text-destructive"
          onClick={() => show({ type: 'remove', personId: member.id })}
        >
          Remove member
        </Button>
      )}
    </div>
  );
}

export function Invitations({ className }: { className?: string }) {
  const { workspace, minute, change, canManage, personOf } = useApp();
  if (!canManage || workspace.invitations.length === 0) return null;
  return (
    <section className={className}>
      <h2 className="type-h4">Invited</h2>
      <ul className="mt-1 divide-y">
        {workspace.invitations.map((invitation) => {
          const left = 7 * 1440 - (minute - invitation.sentAt);
          return (
            <li key={invitation.id} className="type-small flex min-h-13 items-center gap-3 py-2">
              <Mail aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{invitation.email}</span>
                <span className="block text-muted-foreground">
                  {roleLabel(invitation.role)}, by{' '}
                  {personOf(invitation.invitedBy)?.name ?? 'a former member'}.{' '}
                  {invitation.delivery === 'UNKNOWN'
                    ? 'It is unknown whether the email was sent.'
                    : `Ends in ${duration(left)}.`}
                </span>
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Actions for ${invitation.email}`}
                    className="pointer-coarse:size-11"
                  >
                    <Ellipsis aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() =>
                      change(
                        { type: 'resend', invitationId: invitation.id },
                        'New invitation created. The old link no longer works',
                      )
                    }
                  >
                    Send again
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() =>
                      change(
                        { type: 'revoke', invitationId: invitation.id },
                        `Invitation for ${invitation.email} revoked`,
                      )
                    }
                  >
                    Revoke
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
