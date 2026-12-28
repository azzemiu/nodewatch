import { ChevronRight, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useShortcuts } from '../shared/use-app';
import { cn } from '@/lib/utils';
import { useApp, useMemory } from './app';
import { type Decision, DECISION_GROUPS, decisionsOf } from './decisions';
import { useDialog } from './dialogs';
import { roleLabel, stageOf } from './model';
import { Empty, HealthIcon, Kbd, PersonChooser, TaskIcon } from './parts';
import { AssetRecord, IncidentRecord, Record, TaskRecord } from './records';
import { PageHeader, Split, useIsSplit } from './shell';

export function InboxPage() {
  const app = useApp();
  const { go, item, may, change, me, conditionOf } = app;
  const show = useDialog();
  const all = decisionsOf(app);
  const waiting = all.filter(({ group }) => group !== 'watching').length;
  const isBusy = all.some(({ group }) => group === 'now' || group === 'today');
  // What can wait is closed while something cannot. A link into a closed group opens it.
  const [toggled, setToggled] = useMemory<Partial<Record<Decision['group'], boolean>>>(
    'inbox.groups',
    {},
  );
  const asked = all.find(({ id }) => id === item)?.group;
  const isOpen = (group: Decision['group']) =>
    toggled[group] ?? (!isBusy || !['later', 'watching'].includes(group) || group === asked);
  const list = all.filter(({ group }) => isOpen(group));
  const index = Math.max(
    list.findIndex(({ id }) => id === item),
    0,
  );
  const current = list[index];
  const isSplit = useIsSplit();
  const open = (next: Decision | undefined) => {
    if (next) go({ item: next.id, replace: item !== undefined });
  };
  /** Keeps the place in the queue: what follows is opened, not the beginning. */
  const act = (decision: Decision) => {
    const { incident, task, invitation, asset } = decision;
    const next = list[index + 1] ?? list[index - 1];
    if (incident) {
      if (!may('incidents:respond')) return;
      const stage = stageOf(incident);
      if (stage === 'RECOVERED') return show({ type: 'resolve', incident });
      if (stage !== 'OPEN') return;
      change({ type: 'acknowledge', ids: [incident.id] }, `${decision.title} acknowledged`);
    } else if (task) {
      if (!may('tasks:write')) return;
      if (task.assigneeId) change({ type: 'move-task', id: task.id, to: 'DONE' }, 'Task done');
      else {
        change(
          { type: 'edit-task', id: task.id, next: { assigneeId: me }, what: 'assignee' },
          'Assigned to you',
        );
      }
    } else if (invitation) {
      change({ type: 'resend', id: invitation.id }, 'Invitation will be sent again');
    } else if (asset && !asset.ownerId && may('assets:manage')) {
      change({ type: 'own-asset', id: asset.id, to: me }, `${asset.name} is yours`);
    } else return;
    if (next && item !== undefined) go({ item: next.id, replace: true });
  };
  useShortcuts({
    j: () => open(list[index + 1]),
    k: () => open(list[index - 1]),
    e: () => current && act(current),
    a: () => {
      if (!current || !may('tasks:write')) return;
      if (current.incident) {
        change({ type: 'assign-incident', id: current.incident.id, to: me }, 'Assigned to you');
      }
    },
  });
  return (
    <>
      <PageHeader
        title="For you"
        text={waiting === 0 ? 'Nothing waits' : `${waiting} waiting`}
        actions={
          all.length > 1 && (
            <span className="type-caption flex items-center gap-1.5 text-muted-foreground max-md:hidden pointer-coarse:hidden">
              <Kbd>J</Kbd>
              <Kbd>K</Kbd> move
              <Kbd className="ml-2">E</Kbd> next step
            </span>
          )
        }
      />
      {all.length === 0 ? (
        <Empty
          title="Nothing waits for you"
          action={
            <Button variant="outline" onClick={() => go({ screen: 'overview' })}>
              Go to the overview
            </Button>
          }
        >
          Outages, tasks and invitations that need you appear here. Everything else is in the
          overview.
        </Empty>
      ) : (
        <Split
          label="Selected item"
          isOpen={item !== undefined}
          onBack={() => go({ item: undefined })}
          backLabel="For you"
          list={
            <div className="min-h-0 flex-1 overflow-y-auto pb-4">
              {waiting === 0 && (
                <p className="type-small px-4 pt-4 text-muted-foreground">
                  Nothing waits for you. This is only for your information.
                </p>
              )}
              {DECISION_GROUPS.map(({ id, label }) => {
                const items = all.filter(({ group }) => group === id);
                if (items.length === 0) return null;
                return (
                  <section key={id} aria-label={label}>
                    <h2 className="px-2 pt-3 pb-1">
                      <button
                        type="button"
                        aria-expanded={isOpen(id)}
                        onClick={() => setToggled({ ...toggled, [id]: !isOpen(id) })}
                        className="type-small flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-left font-semibold hover:bg-accent/60 pointer-coarse:h-11"
                      >
                        {label}
                        <span className="font-normal text-muted-foreground tabular-nums">
                          {items.length}
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className={cn(
                            'ml-auto size-4 text-muted-foreground transition-transform',
                            isOpen(id) && 'rotate-90',
                          )}
                        />
                      </button>
                    </h2>
                    <ul className="nw-fold px-2" hidden={!isOpen(id)}>
                      {(isOpen(id) ? items : []).map((decision) => {
                        const { incident, task, asset, invitation } = decision;
                        return (
                          <li key={decision.id}>
                            <button
                              type="button"
                              aria-current={
                                decision === current && (isSplit || item) ? 'true' : undefined
                              }
                              onClick={() => open(decision)}
                              className="flex min-h-(--nw-line) w-full items-center gap-3 rounded-md px-2.5 py-(--nw-row) text-left transition-colors hover:bg-accent/60 aria-[current]:bg-accent"
                            >
                              <span>
                                {task ? (
                                  <TaskIcon state={task.state} />
                                ) : invitation ? (
                                  <Mail
                                    aria-hidden="true"
                                    className="size-4 text-muted-foreground"
                                  />
                                ) : (
                                  asset && (
                                    <HealthIcon
                                      health={conditionOf(asset).health}
                                      isQuiet={!incident}
                                    />
                                  )
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="type-small block truncate font-medium">
                                  {decision.title}
                                </span>
                                <span className="type-caption block truncate text-muted-foreground">
                                  {decision.hint}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          }
        >
          {current && <Detail decision={current} onAct={() => act(current)} />}
        </Split>
      )}
    </>
  );
}

function Detail({ decision, onAct }: { decision: Decision; onAct: () => void }) {
  const { may, change } = useApp();
  const { incident, task, asset, invitation, why } = decision;
  if (incident) return <IncidentRecord incident={incident} reason={why} />;
  if (task) return <TaskRecord task={task} reason={why} />;
  if (invitation) {
    return (
      <Record>
        <header>
          <p className="type-caption text-muted-foreground">
            Invitation as {roleLabel(invitation.role)}
          </p>
          <h2 className="type-h2 mt-0.5 break-all">{invitation.email}</h2>
          <p className="type-small mt-1.5 max-w-[64ch] text-pretty text-muted-foreground">{why}</p>
          <div className="mt-4 flex gap-2">
            <Button onClick={onAct}>Send again</Button>
            <Button
              variant="outline"
              onClick={() => change({ type: 'revoke', id: invitation.id }, 'Invitation revoked')}
            >
              Revoke
            </Button>
          </div>
        </header>
      </Record>
    );
  }
  if (!asset) return null;
  return (
    <>
      {!asset.ownerId && may('assets:manage') && (
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3 sm:px-8">
          <p className="type-small flex-1 basis-48">Who takes care of it?</p>
          <Button size="sm" onClick={onAct}>
            Take it
          </Button>
          <PersonChooser
            label="Owner"
            value={undefined}
            align="end"
            onSelect={(id) => change({ type: 'own-asset', id: asset.id, to: id }, 'Owner changed')}
          >
            <Button size="sm" variant="outline">
              Give it to somebody
            </Button>
          </PersonChooser>
        </div>
      )}
      <AssetRecord key={asset.id} asset={asset} reason={why} />
    </>
  );
}
