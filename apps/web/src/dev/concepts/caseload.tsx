import {
  Box,
  ChevronLeft,
  ChevronsUpDown,
  CircleAlert,
  Inbox,
  type LucideIcon,
  Mail,
  Plus,
  Search,
  Settings,
  SquareKanban,
  Users,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { Board } from './shared/board';
import { type Decision, decisionsOf, GROUPS } from './shared/decisions';
import { useDialog, useWorkspaceForm } from './shared/dialogs';
import { Flip } from './shared/flip';
import {
  AccountMenu,
  BellIcon,
  Notifications,
  PersonMenu,
  TaskStateMenu,
  useUnread,
  workOf,
} from './shared/menus';
import {
  describeHealth,
  dueLabel,
  duration,
  headline,
  healthAt,
  KINDS,
  moment,
  phaseOf,
  plural,
  roleLabel,
  ROLES,
  sortedByHealth,
  summaryOf,
  type Task,
  TASK_KIND_LABEL,
  TASK_STATES,
  type TaskState,
} from './shared/model';
import {
  EmptyNote,
  Face,
  HealthIcon,
  HealthText,
  Key,
  PhaseText,
  ResponseChart,
  TaskIcon,
} from './shared/parts';
import {
  AssetRecord,
  DueMenu,
  IncidentRecord,
  IncidentSteps,
  Invitations,
  MemberRecord,
  TaskRecord,
} from './shared/records';
import { SettingsContent } from './shared/settings';
import { ConceptFrame, DetailPanel, type Layers, WorkspaceMenu } from './shared/shell';
import { type Screen, useApp, useShortcuts } from './shared/use-app';
import { useMedia } from './shared/use-media';

const PAGES: { screen: Screen; label: string; short: string; Icon: LucideIcon }[] = [
  { screen: 'overview', label: 'For you', short: 'For you', Icon: Inbox },
  { screen: 'incidents', label: 'Incidents', short: 'Incidents', Icon: CircleAlert },
  { screen: 'tasks', label: 'Board', short: 'Board', Icon: SquareKanban },
  { screen: 'assets', label: 'Assets', short: 'Assets', Icon: Box },
  { screen: 'members', label: 'Members', short: 'People', Icon: Users },
  { screen: 'settings', label: 'Settings', short: 'Settings', Icon: Settings },
];

/** A queue of decisions, and one case at a time with its next step. */
export function Caseload() {
  const isWide = useMedia('(min-width: 64rem)');
  return (
    <ConceptFrame>
      {(layers) => (
        <div className="flex h-(--app-height) bg-sidebar max-lg:flex-col">
          {isWide ? <Sidebar layers={layers} /> : <MobileBar layers={layers} />}
          <div className="cl-sheet flex min-h-0 min-w-0 flex-1 bg-background">
            <Content />
          </div>
          <TabBar />
        </div>
      )}
    </ConceptFrame>
  );
}

function useCounts(): Partial<Record<Screen, number>> {
  const { workspace, minute, me } = useApp();
  return {
    overview: decisionsOf(workspace, minute, me.id).filter(({ step }) => step).length,
    incidents: summaryOf(workspace, minute).active,
  };
}

function Switcher({ layers, children }: { layers: Layers; children: ReactNode }) {
  const { minute, me } = useApp();
  return (
    <WorkspaceMenu
      layers={layers}
      renderWorkspace={(entry, isOpen) => {
        const waiting = decisionsOf(entry, minute, me.id).filter(({ step }) => step).length;
        return (
          <span className="flex w-full items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className={cn('block truncate', isOpen ? 'font-semibold' : 'font-medium')}>
                {entry.name}
              </span>
              <span className="type-caption block truncate text-muted-foreground">
                {roleLabel(entry.role)}, {headline(entry, minute).toLowerCase()}
              </span>
            </span>
            {waiting > 0 && (
              <span className="type-caption shrink-0 rounded-full bg-accent px-2 py-0.5 font-medium tabular-nums">
                {waiting} for you
              </span>
            )}
          </span>
        );
      }}
    >
      {children}
    </WorkspaceMenu>
  );
}

const ROW =
  'type-small flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground data-[state=open]:bg-sidebar-accent';

function Sidebar({ layers }: { layers: Layers }) {
  const { workspace, screen, go, hasWorkspace, me } = useApp();
  const counts = useCounts();
  const unread = useUnread();
  return (
    <div className="flex w-56 shrink-0 flex-col gap-4 p-3">
      <Switcher layers={layers}>
        <button
          type="button"
          className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent"
        >
          <NodewatchLogo variant="mark" width={22} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">
              {hasWorkspace ? workspace.name : 'No workspace yet'}
            </span>
            {hasWorkspace && (
              <span className="type-caption block text-muted-foreground">
                {roleLabel(workspace.role)}
              </span>
            )}
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
          <span className="sr-only">Switch workspace</span>
        </button>
      </Switcher>
      <button
        type="button"
        onClick={layers.openPalette}
        className="type-small flex h-8 items-center gap-2.5 rounded-md border bg-background px-2 text-muted-foreground transition-colors hover:text-foreground"
      >
        <Search aria-hidden="true" className="size-4" />
        Search
        <span className="ml-auto flex gap-1">
          <Key>Ctrl</Key>
          <Key>K</Key>
        </span>
      </button>
      {hasWorkspace && (
        <nav aria-label="Main">
          <ul className="grid gap-px">
            {PAGES.map(({ screen: page, label, Icon }) => (
              <li key={page}>
                <button
                  type="button"
                  aria-current={screen === page ? 'page' : undefined}
                  onClick={() => go({ screen: page })}
                  className={cn(
                    ROW,
                    'aria-[current]:bg-sidebar-accent aria-[current]:font-medium aria-[current]:text-foreground',
                  )}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  {label}
                  {!!counts[page] && (
                    <span className="type-caption ml-auto tabular-nums">{counts[page]}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div className="mt-auto grid gap-px">
        {hasWorkspace && (
          <Notifications side="right">
            <button type="button" className={ROW}>
              <BellIcon count={0} />
              Notifications
              {unread > 0 && (
                <span className="type-caption ml-auto tabular-nums">
                  {unread}
                  <span className="sr-only"> unread</span>
                </span>
              )}
            </button>
          </Notifications>
        )}
        <AccountMenu side="top">
          <button type="button" className={cn(ROW, 'h-10')}>
            <Face person={me} />
            <span className="truncate text-foreground">{me.name}</span>
            <span className="sr-only">Account and theme</span>
          </button>
        </AccountMenu>
      </div>
    </div>
  );
}

function MobileBar({ layers }: { layers: Layers }) {
  const { workspace, me, hasWorkspace } = useApp();
  const unread = useUnread();
  const button =
    'inline-flex size-11 items-center justify-center rounded-md transition-colors active:bg-sidebar-accent';
  return (
    <header className="flex h-13 shrink-0 items-center px-2">
      <Switcher layers={layers}>
        <button type="button" className="flex h-11 min-w-0 items-center gap-2 rounded-md px-2">
          <NodewatchLogo variant="mark" width={20} className="shrink-0" />
          <span className="truncate text-sm font-semibold">
            {hasWorkspace ? workspace.name : 'No workspace yet'}
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="sr-only">Switch workspace</span>
        </button>
      </Switcher>
      <span className="ml-auto flex shrink-0">
        <button type="button" aria-label="Search" className={button} onClick={layers.openPalette}>
          <Search aria-hidden="true" className="size-4" />
        </button>
        {hasWorkspace && (
          <Notifications>
            <button type="button" aria-label={`Notifications, ${unread} unread`} className={button}>
              <BellIcon count={unread} />
            </button>
          </Notifications>
        )}
        <AccountMenu>
          <button type="button" aria-label="Account and theme" className={button}>
            <Face person={me} className="size-7" />
          </button>
        </AccountMenu>
      </span>
    </header>
  );
}

/** The five places that people need on the way. Settings are in the account menu. */
function TabBar() {
  const { screen, item, go, hasWorkspace } = useApp();
  const counts = useCounts();
  // An open case needs the room for its own step.
  if (!hasWorkspace || screen === 'new-workspace' || (item && screen !== 'tasks')) return null;
  return (
    <nav
      aria-label="Main"
      className="grid shrink-0 grid-cols-5 border-t bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {PAGES.slice(0, 5).map(({ screen: page, short, Icon }) => (
        <button
          key={page}
          type="button"
          aria-current={screen === page ? 'page' : undefined}
          onClick={() => go({ screen: page })}
          className="relative flex h-14 flex-col items-center justify-center gap-1 text-[0.6875rem] text-muted-foreground aria-[current]:font-medium aria-[current]:text-foreground landscape:max-lg:h-11 landscape:max-lg:flex-row landscape:max-lg:gap-3.5"
        >
          <span className="relative">
            <Icon aria-hidden="true" className="size-5" />
            {!!counts[page] && (
              <span className="absolute -top-1.5 left-3 min-w-4 rounded-full bg-primary px-1 text-[0.625rem] leading-4 font-semibold text-primary-foreground tabular-nums">
                {counts[page]}
              </span>
            )}
          </span>
          {short}
        </button>
      ))}
    </nav>
  );
}

function Content() {
  const { screen, hasWorkspace, workspace } = useApp();
  if (!hasWorkspace || screen === 'new-workspace') return <Start />;
  const pages: Record<Exclude<Screen, 'new-workspace'>, ReactNode> = {
    overview: <ForYou key={workspace.id} />,
    incidents: <Incidents />,
    tasks: <Kanban />,
    assets: <Assets />,
    members: <Members />,
    settings: (
      <main
        id="content"
        tabIndex={-1}
        className="flex-1 overflow-y-auto px-5 py-6 outline-none sm:px-8"
      >
        <h1 className="type-h2">Settings</h1>
        <div className="max-w-3xl">
          <SettingsContent key={workspace.id + workspace.name} />
        </div>
      </main>
    ),
  };
  return pages[screen];
}

/** A list and the open entry. On small screens one of them. */
function MasterDetail({
  title,
  text,
  tools,
  list,
  hasItem,
  children,
}: {
  title: string;
  text?: ReactNode;
  tools?: ReactNode;
  list: ReactNode;
  /** The person has chosen an entry, and it is not only the first one. */
  hasItem: boolean;
  children: ReactNode;
}) {
  const { go } = useApp();
  return (
    <main id="content" tabIndex={-1} className="flex min-w-0 flex-1 outline-none">
      <section
        aria-label={title}
        className={cn(
          'flex w-full shrink-0 flex-col lg:w-80 lg:border-r xl:w-96',
          hasItem && 'max-lg:hidden',
        )}
      >
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-2">
          <div className="min-w-0">
            <h1 className="type-h3">{title}</h1>
            {text && <p className="type-small text-muted-foreground">{text}</p>}
          </div>
          {tools}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-8">{list}</div>
      </section>
      <section
        aria-label="Details"
        className={cn('flex min-w-0 flex-1 flex-col', !hasItem && 'max-lg:hidden')}
      >
        <button
          type="button"
          onClick={() => go({ replace: true })}
          className="flex h-12 shrink-0 items-center gap-1 border-b px-3 text-sm lg:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          {title}
        </button>
        <div className="cl-case min-h-0 flex-1 overflow-y-auto">{children}</div>
      </section>
    </main>
  );
}

function ListItem({
  isOpen,
  icon,
  title,
  hint,
  end,
  onOpen,
  flip,
}: {
  isOpen: boolean;
  icon: ReactNode;
  title: ReactNode;
  hint: ReactNode;
  end?: ReactNode;
  onOpen: () => void;
  flip?: string;
}) {
  return (
    <li data-flip={flip}>
      <button
        type="button"
        aria-current={isOpen || undefined}
        onClick={onOpen}
        className="cl-item flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-accent/60 pointer-coarse:py-3"
      >
        <span className="mt-0.5">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="type-small block truncate text-muted-foreground">{hint}</span>
        </span>
        {end}
      </button>
    </li>
  );
}

function DecisionIcon({ decision }: { decision: Decision }) {
  const { minute } = useApp();
  const { asset, task, invitation } = decision;
  if (invitation) return <Mail aria-hidden="true" className="size-4 text-muted-foreground" />;
  if (task) return <TaskIcon state={task.state} />;
  if (decision.step === 'own' && asset) {
    return <Face person={undefined} className="size-4" />;
  }
  return asset ? <HealthIcon health={healthAt(asset, minute)} /> : null;
}

function ForYou() {
  const { workspace, minute, me, item, go, canWork, canManage } = useApp();
  const show = useDialog();
  const decisions = decisionsOf(workspace, minute, me.id);
  /** Which place in the list was open, so that the next entry follows a finished one. */
  const [place, setPlace] = useState(0);
  const found = decisions.findIndex(({ id }) => id === item);
  if (found >= 0 && found !== place) setPlace(found);
  const open = decisions[found >= 0 ? found : Math.min(place, decisions.length - 1)];
  const step = useStep(open);
  const move = (by: number) => {
    const at = open ? decisions.indexOf(open) : 0;
    const next = decisions[Math.max(0, Math.min(decisions.length - 1, at + by))];
    if (next) go({ item: next.id, replace: true });
  };
  useShortcuts({
    j: () => move(1),
    k: () => move(-1),
    ArrowDown: () => move(1),
    ArrowUp: () => move(-1),
    e: () => step?.run?.(),
  });
  const waiting = decisions.filter((decision) => decision.step).length;

  if (workspace.assets.length === 0) {
    return (
      <main
        id="content"
        tabIndex={-1}
        className="flex-1 overflow-y-auto px-5 py-10 outline-none sm:px-10"
      >
        <h1 className="type-h2">{workspace.name} is ready</h1>
        <p className="type-body mt-1 max-w-[52ch] text-pretty text-muted-foreground">
          Decisions will collect here as soon as there is something to look after. Two of them are
          yours now.
        </p>
        <ol className="mt-8 max-w-2xl divide-y border-y">
          {[
            {
              title: 'Which service must never fail unnoticed?',
              text: 'Nodewatch checks its address every minute.',
              label: 'Add a service',
              dialog: { type: 'asset' } as const,
            },
            {
              title: 'Who responds when it does?',
              text: 'Invite the people who share the work.',
              label: 'Invite somebody',
              dialog: { type: 'invite' } as const,
            },
          ].map(({ title, text, label, dialog }, index) => (
            <li key={label} className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div>
                <h2 className="type-h4">{title}</h2>
                <p className="type-small text-muted-foreground">{text}</p>
              </div>
              {canManage && (
                <Button variant={index === 0 ? 'default' : 'outline'} onClick={() => show(dialog)}>
                  {label}
                </Button>
              )}
            </li>
          ))}
        </ol>
      </main>
    );
  }
  return (
    <MasterDetail
      title="For you"
      text={
        !canWork
          ? 'You can follow the work here'
          : waiting === 0
            ? 'Nothing waits for you'
            : `${plural(waiting, 'decision waits', 'decisions wait')} for you`
      }
      hasItem={!!item && found >= 0}
      list={
        <Flip watch={decisions.map(({ id }) => id).join()} reach={160}>
          {GROUPS.map(({ id: group, label }) => {
            const entries = decisions.filter((decision) => decision.group === group);
            if (entries.length === 0) return null;
            return (
              <section key={group} aria-label={label} className="pt-3">
                <h2
                  data-flip={`group-${group}`}
                  className="type-caption px-3 pb-1 text-muted-foreground"
                >
                  {label}
                </h2>
                <ul>
                  {entries.map((decision) => (
                    <ListItem
                      key={decision.id}
                      flip={decision.id}
                      isOpen={decision === open}
                      icon={<DecisionIcon decision={decision} />}
                      title={decision.title}
                      hint={decision.hint}
                      onOpen={() => go({ item: decision.id })}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
          {decisions.length === 0 && (
            <EmptyNote title="All clear" className="px-3">
              {headline(workspace, minute)}. New outages and tasks for you appear here.
            </EmptyNote>
          )}
        </Flip>
      }
    >
      {open ? (
        <Case key={open.id} decision={open} step={step} />
      ) : (
        <CaseBody>
          <h2 className="type-h2">{headline(workspace, minute)}</h2>
          <p className="type-body text-muted-foreground">Nothing needs a decision from you.</p>
          <ul className="mt-2 divide-y border-y">
            {sortedByHealth(
              workspace.assets.filter(({ monitor }) => monitor),
              minute,
            ).map((asset) => (
              <li key={asset.id} className="type-small flex h-10 items-center justify-between">
                <HealthText health={healthAt(asset, minute)} isQuiet>
                  {asset.name}
                </HealthText>
                <span className="text-muted-foreground tabular-nums">
                  {describeHealth(asset, minute)}
                </span>
              </li>
            ))}
          </ul>
        </CaseBody>
      )}
    </MasterDetail>
  );
}

/** The suggested step of a decision. */
function useStep(decision: Decision | undefined): { label: string; run?: () => void } | undefined {
  const { change, me } = useApp();
  const show = useDialog();
  if (!decision?.step) return undefined;
  const { incident, task, invitation, title } = decision;
  switch (decision.step) {
    case 'acknowledge':
      return {
        label: 'Acknowledge',
        run: () =>
          change({ type: 'acknowledge', incidentId: incident!.id }, `${title} acknowledged`),
      };
    case 'resolve':
      return {
        label: 'Write the outcome',
        run: () => show({ type: 'resolve', incidentId: incident!.id }),
      };
    case 'take':
      return {
        label: 'Take it',
        run: () =>
          change({ type: 'assign', taskId: task!.id, personId: me.id }, 'The task is yours'),
      };
    case 'start':
      return {
        label: 'Start',
        run: () => change({ type: 'move', taskId: task!.id, state: 'IN_PROGRESS' }, 'Started'),
      };
    case 'finish':
      return {
        label: 'Mark as done',
        run: () => change({ type: 'move', taskId: task!.id, state: 'DONE' }, 'Done'),
      };
    case 'own':
      return {
        label: 'I look after it',
        run: () =>
          change(
            { type: 'set-owner', assetId: decision.asset!.id, personId: me.id },
            `You look after ${title}`,
          ),
      };
    case 'send-again':
      return {
        label: 'Send again',
        run: () =>
          change({ type: 'resend', invitationId: invitation!.id }, 'New invitation created'),
      };
  }
}

const CaseBody = ({ children }: { children: ReactNode }) => (
  <article className="mx-auto flex max-w-2xl flex-col gap-6 px-5 py-6 sm:px-8 lg:py-10">
    {children}
  </article>
);

/** Why, what to do, and the evidence. In this order. */
function Case({
  decision,
  step,
}: {
  decision: Decision;
  step: { label: string; run?: () => void } | undefined;
}) {
  const { workspace, minute, change, canManage, canWork, personOf, go } = useApp();
  const { incident, asset, task, title, why } = decision;
  const primary = workspace.tasks.find(
    ({ incidentId, kind }) => incident && incidentId === incident.id && kind === 'PRIMARY',
  );
  const assignable = task ?? primary;
  const last = workspace.incidents.find(
    ({ assetId, resolved, id }) => assetId === asset?.id && resolved && id !== incident?.id,
  );
  return (
    <CaseBody>
      <header>
        <h2 className="type-h1 text-balance wrap-anywhere">{title}</h2>
        <p className="type-body mt-2 max-w-[58ch] text-pretty">{why}</p>
      </header>
      {(step ?? (assignable && canWork)) && (
        <div className="cl-step flex flex-wrap items-center gap-2">
          {step && (
            <Button size="lg" onClick={step.run}>
              {step.label}
              <kbd className="font-sans text-xs pointer-coarse:hidden">E</kbd>
            </Button>
          )}
          {assignable && canWork && (
            <PersonMenu
              label="Assign to"
              value={assignable.assigneeId}
              onChange={(personId, name) =>
                change({ type: 'assign', taskId: assignable.id, personId }, `Assigned to ${name}`)
              }
            >
              <Button size="lg" variant="outline">
                <Face person={personOf(assignable.assigneeId)} className="size-5" />
                {personOf(assignable.assigneeId)?.name ?? 'Assign'}
              </Button>
            </PersonMenu>
          )}
          {task && (
            <DueMenu task={task}>
              <Button size="lg" variant="outline">
                {dueLabel(task.dueIn)}
              </Button>
            </DueMenu>
          )}
          {decision.step === 'own' && canManage && (
            <PersonMenu
              label="Owner"
              none="No owner"
              value={undefined}
              onChange={(personId, name) =>
                change(
                  { type: 'set-owner', assetId: asset!.id, personId },
                  `${name} looks after ${title}`,
                )
              }
            >
              <Button size="lg" variant="outline">
                Somebody else
              </Button>
            </PersonMenu>
          )}
          {decision.invitation && (
            <Button
              size="lg"
              variant="outline"
              onClick={() =>
                change({ type: 'revoke', invitationId: decision.invitation!.id }, 'Revoked')
              }
            >
              Revoke
            </Button>
          )}
        </div>
      )}
      {asset?.monitor && (
        <ResponseChart
          asset={asset}
          minute={minute}
          span={incident && incident.openedAt < minute - 170 ? 240 : 120}
        />
      )}
      {incident && asset && <IncidentSteps incident={incident} asset={asset} />}
      {last && (
        <section>
          <h3 className="type-label">Last time</h3>
          <p className="type-small mt-1 text-pretty">
            {last.resolved?.outcome}{' '}
            <span className="text-muted-foreground">
              {personOf(last.resolved?.by)?.name}, {moment(last.openedAt)}
            </span>
          </p>
        </section>
      )}
      {task && asset && !asset.monitor && (
        <p className="type-small text-muted-foreground">
          Belongs to {asset.name}, {asset.address}.
        </p>
      )}
      {asset && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => go({ screen: 'assets', item: asset.id })}
        >
          Open {asset.name}
        </Button>
      )}
    </CaseBody>
  );
}

function Incidents() {
  const { workspace, minute, item, go, personOf } = useApp();
  const rows = [...workspace.incidents]
    .sort((a, b) => b.openedAt - a.openedAt)
    .flatMap((incident) => {
      const asset = workspace.assets.find(({ id }) => id === incident.assetId);
      return asset ? [{ incident, asset, phase: phaseOf(incident, asset, minute) }] : [];
    });
  const groups = [
    { label: 'Active', rows: rows.filter(({ phase }) => phase !== 'resolved') },
    { label: 'Resolved', rows: rows.filter(({ phase }) => phase === 'resolved') },
  ];
  const open = rows.find(({ incident }) => incident.id === item) ?? rows[0];
  return (
    <MasterDetail
      title="Incidents"
      hasItem={!!item}
      list={
        <>
          {groups.map(({ label, rows: entries }) => (
            <section key={label} aria-label={label} className="pt-3">
              <h2 className="type-caption px-3 pb-1 text-muted-foreground">{label}</h2>
              <ul>
                {entries.map(({ incident, asset, phase }) => (
                  <ListItem
                    key={incident.id}
                    isOpen={incident === open?.incident}
                    icon={<Face person={personOf(incident.acknowledged?.by)} className="size-6" />}
                    title={asset.name}
                    hint={<PhaseText phase={phase} />}
                    end={
                      <span className="type-caption shrink-0 text-right text-muted-foreground tabular-nums">
                        {moment(incident.openedAt)}
                        <span className="block">
                          {duration((incident.resolved?.at ?? minute) - incident.openedAt)}
                        </span>
                      </span>
                    }
                    onOpen={() => go({ item: incident.id })}
                  />
                ))}
                {entries.length === 0 && (
                  <li className="type-small px-3 py-2 text-muted-foreground">
                    {label === 'Active' ? 'Nothing is broken.' : 'None yet.'}
                  </li>
                )}
              </ul>
            </section>
          ))}
        </>
      }
    >
      <CaseBody>
        {open ? (
          <IncidentRecord incident={open.incident} />
        ) : (
          <EmptyNote title="No incidents yet">
            Three failed checks in a row open one, with a task for the owner of the service.
          </EmptyNote>
        )}
      </CaseBody>
    </MasterDetail>
  );
}

function ListSearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <Input
      type="search"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={({ target }) => onChange(target.value)}
      className="mt-1 w-full"
    />
  );
}

function Assets() {
  const { workspace, minute, item, go, canManage } = useApp();
  const show = useDialog();
  const [search, setSearch] = useState('');
  const found = sortedByHealth(workspace.assets, minute).filter(({ name, address }) =>
    `${name} ${address}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const open = workspace.assets.find(({ id }) => id === item) ?? found[0];
  return (
    <MasterDetail
      title="Assets"
      hasItem={!!item}
      tools={
        <>
          {canManage && (
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Add an asset"
              className="pointer-coarse:size-11"
              onClick={() => show({ type: 'asset' })}
            >
              <Plus aria-hidden="true" />
            </Button>
          )}
          <ListSearch value={search} onChange={setSearch} label="Name or address" />
        </>
      }
      list={
        <ul className="pt-1">
          {found.map((asset) => (
            <ListItem
              key={asset.id}
              isOpen={asset === open}
              icon={<HealthIcon health={healthAt(asset, minute)} isQuiet />}
              title={asset.name}
              hint={KINDS[asset.kind].one}
              end={
                asset.monitor && (
                  <span className="type-small text-muted-foreground tabular-nums">
                    {describeHealth(asset, minute)}
                  </span>
                )
              }
              onOpen={() => go({ item: asset.id })}
            />
          ))}
          {found.length === 0 && (
            <li>
              <EmptyNote
                className="px-3"
                title={search ? `Nothing matches “${search}”` : 'No assets yet'}
              >
                {!search && 'Add the services and devices that your team looks after.'}
              </EmptyNote>
            </li>
          )}
        </ul>
      }
    >
      <CaseBody>{open && <AssetRecord key={open.id} asset={open} />}</CaseBody>
    </MasterDetail>
  );
}

function Members() {
  const { workspace, item, go, canManage, me } = useApp();
  const show = useDialog();
  const [search, setSearch] = useState('');
  const found = workspace.members.filter((member) =>
    `${member.name} ${roleLabel(member.role)} ${canManage ? member.email : ''}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const open = workspace.members.find(({ id }) => id === item) ?? found[0];
  const most = Math.max(
    1,
    ...workspace.members.map(({ id }) => workOf(workspace.tasks, id).length),
  );
  return (
    <MasterDetail
      title="Members"
      hasItem={!!item}
      tools={
        <>
          {canManage && (
            <Button size="sm" variant="outline" onClick={() => show({ type: 'invite' })}>
              <Plus aria-hidden="true" />
              Invite
            </Button>
          )}
          <ListSearch
            value={search}
            onChange={setSearch}
            label={canManage ? 'Name, email or role' : 'Name or role'}
          />
        </>
      }
      list={
        <>
          {ROLES.map(({ id: role, label }) => {
            const members = found.filter((member) => member.role === role);
            if (members.length === 0) return null;
            return (
              <section key={role} aria-label={label} className="pt-3">
                <h2 className="type-caption px-3 pb-1 text-muted-foreground">
                  {label} <span className="tabular-nums">{members.length}</span>
                </h2>
                <ul>
                  {members.map((member) => {
                    const load = workOf(workspace.tasks, member.id).length;
                    return (
                      <ListItem
                        key={member.id}
                        isOpen={member === open}
                        icon={<Face person={member} className="size-8 text-xs" />}
                        title={
                          <>
                            {member.name}
                            {member.id === me.id && (
                              <span className="font-normal text-muted-foreground"> (you)</span>
                            )}
                          </>
                        }
                        hint={
                          canManage
                            ? member.email
                            : load === 0
                              ? 'No open tasks'
                              : plural(load, 'open task')
                        }
                        end={
                          role !== 'VIEWER' && (
                            <span
                              title={plural(load, 'open task')}
                              className="type-caption flex shrink-0 items-center gap-2 self-center text-muted-foreground tabular-nums"
                            >
                              <span aria-hidden="true" className="flex gap-0.5">
                                {Array.from({ length: most }, (_, index) => (
                                  <span
                                    key={index}
                                    className={cn(
                                      'h-3 w-1 rounded-full',
                                      index < load ? 'bg-foreground/60' : 'bg-border',
                                    )}
                                  />
                                ))}
                              </span>
                              {load}
                              <span className="sr-only"> open tasks</span>
                            </span>
                          )
                        }
                        onOpen={() => go({ item: member.id })}
                      />
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {found.length === 0 && <EmptyNote className="px-3" title="Nobody matches" />}
          <Invitations className="mt-6 px-3" />
        </>
      }
    >
      <CaseBody>{open && <MemberRecord key={open.id} member={open} />}</CaseBody>
    </MasterDetail>
  );
}

const FILTERS = [
  { id: 'all', label: 'Everybody' },
  { id: 'mine', label: 'Mine' },
  { id: 'nobody', label: 'Unassigned' },
] as const;
function Kanban() {
  const { workspace, item, go, me, canWork, change, personOf } = useApp();
  const show = useDialog();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const visible = workspace.tasks.filter(
    ({ assigneeId }) =>
      filter === 'all' || (filter === 'mine' ? assigneeId === me.id : assigneeId === undefined),
  );
  const open = workspace.tasks.find(({ id }) => id === item);
  const kinds = { PRIMARY: 0, FOLLOW_UP: 1, PLANNED: 1 };
  const columns = TASK_STATES.map(({ id, label }) => {
    const items = visible
      .filter(({ state }) => state === id)
      .sort((a, b) => kinds[a.kind] - kinds[b.kind] || (a.dueIn ?? 99) - (b.dueIn ?? 99));
    return {
      id,
      label,
      items,
      header: (
        <h2 className="flex items-center gap-2 px-1 pb-3 text-sm font-semibold">
          <TaskIcon state={id} />
          {label}
          <span className="font-normal text-muted-foreground tabular-nums">{items.length}</span>
        </h2>
      ),
    };
  });
  const canDrag = (task: Task) => canWork && (task.kind !== 'PRIMARY' || task.state === 'TODO');
  return (
    <main id="content" tabIndex={-1} className="flex min-w-0 flex-1 outline-none">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 px-5 pt-5 pb-4 sm:px-6">
          <h1 className="type-h3 mr-2">Board</h1>
          <div role="group" aria-label="Filter" className="flex rounded-md bg-accent p-0.5">
            {FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
                className="type-small h-7 rounded-sm px-2.5 text-muted-foreground transition-colors aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-xs pointer-coarse:h-11"
              >
                {label}
              </button>
            ))}
          </div>
          {canWork && (
            <Button size="sm" className="ml-auto" onClick={() => show({ type: 'task' })}>
              <Plus aria-hidden="true" />
              New task
            </Button>
          )}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10 sm:px-6">
          <div className="grid gap-x-5 gap-y-8 [--board-gap:0.5rem] md:grid-cols-3">
            <Board
              columns={columns}
              canDrag={canDrag}
              onMove={(task, column) => {
                if (column === task.state || (task.kind === 'PRIMARY' && column === 'DONE')) return;
                const label = TASK_STATES.find(({ id }) => id === column)?.label;
                change(
                  { type: 'move', taskId: task.id, state: column as TaskState },
                  task.kind === 'PRIMARY'
                    ? 'Started, and the incident is acknowledged'
                    : `Moved to ${label}`,
                );
              }}
              columnClassName="cl-column flex min-w-0 flex-col rounded-lg transition-colors md:min-h-96"
              empty={
                <span className="block rounded-lg border border-dashed px-3 py-6 text-center">
                  {filter === 'all' ? 'Nothing here' : 'Nothing for this filter'}
                </span>
              }
              renderItem={(task) => (
                <BoardCard
                  task={task}
                  isOpen={task.id === item}
                  onOpen={() => go({ item: task.id })}
                  person={personOf(task.assigneeId)?.name}
                />
              )}
            />
          </div>
        </div>
      </div>
      <DetailPanel
        title={open?.title}
        onClose={() => go({ replace: true })}
        className="w-96 shrink-0 border-l p-6"
      >
        {open && <TaskRecord task={open} />}
      </DetailPanel>
    </main>
  );
}
function BoardCard({
  task,
  isOpen,
  onOpen,
  person,
}: {
  task: Task;
  isOpen: boolean;
  onOpen: () => void;
  person: string | undefined;
}) {
  const { workspace, minute, canWork, personOf } = useApp();
  const asset = workspace.assets.find(({ id }) => id === task.assetId);
  const isLate = task.state !== 'DONE' && (task.dueIn ?? 0) < 0;
  return (
    <div
      data-open={isOpen || undefined}
      className="cl-card relative rounded-lg border bg-card p-3 transition-[border-color,box-shadow]"
    >
      <button
        type="button"
        onClick={onOpen}
        className="block w-full pr-7 text-left text-sm font-medium text-pretty after:absolute after:inset-0 after:rounded-lg"
      >
        {task.title}
      </button>
      {canWork && (
        <TaskStateMenu task={task}>
          <button
            type="button"
            aria-label={`Move ${task.title}`}
            className="absolute top-2 right-2 z-10 inline-flex size-7 items-center justify-center rounded-md hover:bg-accent pointer-coarse:top-0 pointer-coarse:right-0 pointer-coarse:size-11"
          >
            <TaskIcon state={task.state} />
          </button>
        </TaskStateMenu>
      )}
      <div className="type-small mt-2 flex items-center gap-2 text-muted-foreground">
        {asset?.monitor && task.kind === 'PRIMARY' ? (
          <HealthText health={healthAt(asset, minute)} />
        ) : (
          TASK_KIND_LABEL[task.kind]
        )}
        <span className={cn('ml-auto', isLate && 'text-destructive')}>
          {task.state === 'DONE' ? 'Finished' : dueLabel(task.dueIn)}
        </span>
        <Face person={personOf(task.assigneeId)} className="size-5" />
        <span className="sr-only">Assigned to {person ?? 'nobody'}</span>
      </div>
    </div>
  );
}

/** A new account has decisions too: whom to join, and whether to start something. */
function Start() {
  const { world, dispatch, go, workspaces } = useApp();
  const form = useWorkspaceForm();
  const offers = world.received;
  const [chosen, setChosen] = useState<string>();
  const open = offers.find(({ workspace }) => workspace.id === (chosen ?? offers[0]?.workspace.id));
  const isCreating = !open || chosen === 'create' || workspaces.length > 0;
  const choice = (id: string, title: string, hint: string, isOpen: boolean, icon: ReactNode) => (
    <ListItem
      key={id}
      isOpen={isOpen}
      icon={icon}
      title={title}
      hint={hint}
      onOpen={() => setChosen(id)}
    />
  );
  return (
    <main
      id="content"
      tabIndex={-1}
      className="flex min-w-0 flex-1 outline-none max-lg:flex-col max-lg:overflow-y-auto"
    >
      <section aria-labelledby="start-title" className="shrink-0 lg:w-80 lg:border-r xl:w-96">
        <header className="px-5 pt-5 pb-2">
          <h1 id="start-title" className="type-h3">
            {workspaces.length > 0 ? 'New workspace' : 'Welcome, Mira'}
          </h1>
          <p className="type-small text-muted-foreground">
            {workspaces.length > 0
              ? 'For another team or company'
              : offers.length > 0
                ? 'Join a team, or start your own workspace'
                : 'Start with your own workspace'}
          </p>
        </header>
        <ul className="px-2 pt-2">
          {workspaces.length === 0 &&
            offers.map(({ workspace, from }) =>
              choice(
                workspace.id,
                `Join ${workspace.name}`,
                `Invitation from ${from}`,
                !isCreating && workspace === open?.workspace,
                <Mail aria-hidden="true" className="size-4 text-muted-foreground" />,
              ),
            )}
          {choice(
            'create',
            'Create a workspace',
            'You will be its owner',
            isCreating,
            <Plus aria-hidden="true" className="size-4 text-muted-foreground" />,
          )}
        </ul>
      </section>
      <div className="cl-case min-w-0 flex-1 lg:overflow-y-auto">
        <CaseBody>
          {!isCreating && open ? (
            <>
              <header>
                <h2 className="type-h1 text-balance">Join {open.workspace.name}</h2>
                <p className="type-body mt-2 max-w-[58ch] text-pretty">
                  {open.from} invites you as {roleLabel(open.workspace.role)}. You will respond to
                  incidents and work on tasks. You can leave at any time.
                </p>
              </header>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="lg"
                  onClick={() => {
                    dispatch({ type: 'answer', workspaceId: open.workspace.id, accept: true });
                    go({ screen: 'overview', ws: open.workspace.id });
                  }}
                >
                  Join
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() =>
                    dispatch({ type: 'answer', workspaceId: open.workspace.id, accept: false })
                  }
                >
                  Decline
                </Button>
              </div>
            </>
          ) : (
            <>
              <header>
                <h2 className="type-h1 text-balance">What is your team called?</h2>
                <p className="type-body mt-2 max-w-[58ch] text-pretty">
                  A workspace holds the services, people and work of one team. Nobody else can see
                  it until you invite them.
                </p>
              </header>
              <form noValidate onSubmit={form.submit} className="grid max-w-md gap-4">
                <div>
                  <label htmlFor="start-name" className="sr-only">
                    Name of the workspace
                  </label>
                  <Input
                    id="start-name"
                    autoComplete="organization"
                    placeholder="Harbor Logistics"
                    value={form.name}
                    aria-invalid={!!form.error}
                    aria-describedby="start-hint"
                    onChange={({ target }) => form.setName(target.value)}
                    className="h-12 text-lg md:text-lg"
                  />
                  <p
                    id="start-hint"
                    role={form.error ? 'alert' : undefined}
                    className={cn(
                      'type-small mt-1.5 min-h-5',
                      form.error ? 'text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    {form.error ?? 'You can change it later.'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="lg" aria-disabled={form.isPending}>
                    {form.isPending && <Spinner />}
                    {form.isPending ? 'Creating' : 'Create workspace'}
                  </Button>
                  {workspaces.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="lg"
                      onClick={() => go({ screen: 'overview' })}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </form>
            </>
          )}
        </CaseBody>
      </div>
    </main>
  );
}
