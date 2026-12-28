import {
  AtSign,
  CalendarClock,
  CircleCheck,
  CircleUser,
  CircleX,
  type LucideIcon,
  Mail,
  SquareCheckBig,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useApp, useMemory } from './app';
import { MINUTES_TODAY, moment, type Notice, type NoticeType, stageOf } from './model';
import { Empty, Fact, Finding, Segmented, StageMark, TaskIcon, Who } from './parts';
import { IncidentStep, Record } from './records';
import { PageHeader, Split, useIsSplit } from './shell';

const ICON: Record<NoticeType, [LucideIcon, string]> = {
  OUTAGE: [CircleX, 'text-status-critical'],
  RECOVERY: [CircleCheck, 'text-status-operational'],
  INCIDENT: [CircleUser, 'text-muted-foreground'],
  TASK: [SquareCheckBig, 'text-muted-foreground'],
  MENTION: [AtSign, 'text-muted-foreground'],
  INVITATION: [Mail, 'text-muted-foreground'],
  DEADLINE: [CalendarClock, 'text-status-warning'],
};
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'mine', label: 'For me' },
] as const;

/** The same list beside the sidebar and on its own page. */
export function NotificationList({
  onDone,
  isPanel = false,
  current,
  onOpen,
}: {
  onDone?: () => void;
  isPanel?: boolean;
  current?: string | undefined;
  /** Instead of going to its page. */
  onOpen?: (notice: Notice) => void;
}) {
  const { workspace, unread, change, openTarget } = useApp();
  const [filter, setFilter] = useMemory<(typeof FILTERS)[number]['id']>('notices', 'all');
  const notices = workspace.notices.filter(({ isRead, type }) =>
    filter === 'unread'
      ? !isRead
      : filter === 'mine'
        ? !['OUTAGE', 'RECOVERY'].includes(type)
        : true,
  );
  const groups = [
    { label: 'Today', items: notices.filter(({ at }) => at >= -MINUTES_TODAY) },
    { label: 'Earlier', items: notices.filter(({ at }) => at < -MINUTES_TODAY) },
  ].filter(({ items }) => items.length > 0);
  // Below the title of the panel, or directly below the one of the page.
  const Heading = isPanel ? 'h3' : 'h2';
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        {isPanel && (
          <>
            <h2 className="type-h4">
              Notifications
              <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                {unread} unread
              </span>
            </h2>
            <Button
              variant="ghost"
              size="sm"
              aria-disabled={unread === 0}
              onClick={() => unread > 0 && change({ type: 'read-all' }, 'All marked as read')}
            >
              Mark all as read
            </Button>
          </>
        )}
        <Segmented
          label="Which notifications"
          value={filter}
          options={FILTERS}
          onChange={setFilter}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {groups.map(({ label, items }) => (
          <section key={label} aria-label={label}>
            <Heading className="type-small px-4 pt-4 pb-1 font-semibold">{label}</Heading>
            <ul>
              {items.map((notice) => {
                const [Icon, color] = ICON[notice.type];
                return (
                  <li key={notice.id} className="group/notice relative px-2">
                    <button
                      type="button"
                      aria-current={notice.id === current ? 'true' : undefined}
                      onClick={() => {
                        change({ type: 'read', id: notice.id, isRead: true });
                        onDone?.();
                        if (onOpen) onOpen(notice);
                        else openTarget(notice.target);
                      }}
                      className="flex w-full items-start gap-3 rounded-md py-(--nw-row) pr-10 pl-2.5 text-left transition-colors hover:bg-accent/60 aria-[current]:bg-accent"
                    >
                      <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', color)} />
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'type-small line-clamp-2 block',
                            !notice.isRead && 'font-medium',
                          )}
                        >
                          {notice.title}
                          {!notice.isRead && <span className="sr-only">, unread</span>}
                        </span>
                        <span className="type-caption block text-muted-foreground">
                          {notice.text}
                        </span>
                      </span>
                      <span className="type-caption mt-0.5 shrink-0 text-muted-foreground tabular-nums">
                        {moment(notice.at)}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Mark “${notice.title}” as ${notice.isRead ? 'unread' : 'read'}`}
                      title={notice.isRead ? 'Mark as unread' : 'Mark as read'}
                      onClick={() =>
                        change({ type: 'read', id: notice.id, isRead: !notice.isRead })
                      }
                      className="absolute top-1 right-2 inline-flex size-8 items-center justify-center rounded-md hover:bg-accent pointer-coarse:size-11"
                    >
                      <span
                        className={cn(
                          'size-2 rounded-full',
                          notice.isRead
                            ? 'border border-input opacity-0 group-focus-within/notice:opacity-100 group-hover/notice:opacity-100 pointer-coarse:opacity-100'
                            : 'bg-brand',
                        )}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {groups.length === 0 && (
          <Empty title={filter === 'unread' ? 'Everything is read' : 'No notifications yet'}>
            Outages, recoveries and work that is given to you appear here.
          </Empty>
        )}
      </div>
    </>
  );
}

export function NotificationsPage() {
  const { workspace, item, go, unread, change } = useApp();
  const isSplit = useIsSplit();
  const opened = workspace.notices.find(({ id }) => id === item);
  const notice = opened ?? workspace.notices[0];
  return (
    <>
      <PageHeader
        title="Notifications"
        text={`${unread} unread`}
        actions={
          <Button
            variant="outline"
            size="sm"
            aria-disabled={unread === 0}
            onClick={() => unread > 0 && change({ type: 'read-all' }, 'All marked as read')}
          >
            Mark all as read
          </Button>
        }
      />
      {notice ? (
        <Split
          label="What it is about"
          isOpen={item !== undefined}
          onBack={() => go({ item: undefined })}
          backLabel="Notifications"
          list={
            <NotificationList
              current={isSplit ? notice.id : opened?.id}
              onOpen={({ id }) => go({ item: id, replace: item !== undefined })}
            />
          }
        >
          <About key={notice.id} notice={notice} />
        </Split>
      ) : (
        <Empty title="No notifications yet">
          Outages, recoveries and work that is given to you appear here.
        </Empty>
      )}
    </>
  );
}

/**
 * What happened, how it is now, and the next step. The complete record is one click away and is
 * not repeated here.
 */
function About({ notice }: { notice: Notice }) {
  const { workspace, assetOf, openTarget, conditionOf, responsibleFor, personOf } = useApp();
  const { screen, item } = notice.target;
  const incident =
    screen === 'incidents' ? workspace.incidents.find(({ id }) => id === item) : undefined;
  const task = screen === 'tasks' ? workspace.tasks.find(({ id }) => id === item) : undefined;
  const asset = assetOf(incident?.assetId ?? task?.assetId ?? item);
  const person = incident ? responsibleFor(incident) : personOf(task?.assigneeId);
  const label = incident
    ? 'Open incident'
    : task
      ? 'Open task'
      : screen === 'members'
        ? 'Open members'
        : 'Open';
  return (
    <Record>
      <header>
        <p className="type-caption text-muted-foreground tabular-nums">{moment(notice.at)}</p>
        <h2 className="type-h2 mt-0.5 break-words">{notice.title}</h2>
        <p className="type-small mt-1 max-w-[64ch] text-pretty">{notice.text}</p>
      </header>
      {(incident ?? task ?? asset) && (
        <section aria-label="Now" className="nw-box max-w-xl px-5 py-3">
          <h3 className="type-h4">Now</h3>
          <dl>
            {asset && (
              <Fact label={asset.name.length > 16 ? 'Asset' : asset.name}>
                <span className="flex min-w-0 flex-wrap gap-x-2">
                  {asset.name.length > 16 && <span className="truncate">{asset.name}</span>}
                  <Finding condition={conditionOf(asset)} hasIcon />
                </span>
              </Fact>
            )}
            {incident && (
              <Fact label="Response">
                <StageMark stage={stageOf(incident)} />
              </Fact>
            )}
            {task && (
              <Fact label="Task">
                <span className="flex min-w-0 items-center gap-2">
                  <TaskIcon state={task.state} />
                  <span className="truncate">{task.title}</span>
                </span>
              </Fact>
            )}
            {(incident ?? task) && (
              <Fact label={incident ? 'Responsible' : 'Assignee'}>
                <Who person={person} />
              </Fact>
            )}
          </dl>
        </section>
      )}
      {incident && <IncidentStep incident={incident} />}
      <div>
        <Button variant="outline" onClick={() => openTarget(notice.target)}>
          {label}
        </Button>
      </div>
    </Record>
  );
}
