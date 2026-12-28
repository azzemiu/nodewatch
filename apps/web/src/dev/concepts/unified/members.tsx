import { Ellipsis, UserPlus } from 'lucide-react';
import { type ReactNode, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useApp, useMemory } from './app';
import { useDialog } from './dialogs';
import { type Column, DataGrid, type Sorting } from './list';
import {
  canManageRole,
  DAY,
  DELIVERY,
  duration,
  type Invitation,
  INVITATION_DAYS,
  INVITATION_STATUS,
  invitationStatus,
  longDate,
  type Member,
  moment,
  type Role,
  roleLabel,
  ROLES,
  TASK_STATES,
} from './model';
import {
  Chooser,
  Empty,
  Face,
  Fact,
  Finding,
  Pick,
  SearchField,
  SectionTitle,
  Segmented,
  TaskIcon,
  VALUE_BUTTON,
} from './parts';
import { Record } from './records';
import { PageHeader, Panel } from './shell';

const FILTER = [{ id: 'all', label: 'Role' }, ...ROLES.map(({ id, label }) => ({ id, label }))] as {
  id: string;
  label: string;
}[];
const ORDER: Role[] = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];

export function MembersPage() {
  const { workspace, view, go, item, may, load, personOf, me, now } = useApp();
  const show = useDialog();
  const [search, setSearch] = useMemory('members.search', '');
  const [role, setRole] = useMemory('members.role', 'all');
  const [sorting, setSorting] = useMemory<Sorting>('members.sorting', {
    id: 'role',
    isDown: false,
  });
  const manages = may('members:manage');
  const seesEmails = may('members:view-emails');
  const isInvitations = manages && view === 'invitations';
  const text = search.trim().toLowerCase();
  const { members, invitations } = workspace;
  const pending = invitations.filter((entry) => invitationStatus(entry, now) === 'PENDING').length;
  const found = members.filter(
    (member) =>
      (role === 'all' || member.role === role) &&
      // An address must also not be found by somebody who may not see it.
      `${member.name} ${seesEmails ? member.email : ''}`.toLowerCase().includes(text),
  );
  const columns = useMemo((): Column<Member>[] => {
    const tasks = (member: Member) => load.get(member.id)?.tasks.length ?? 0;
    const assets = (member: Member) => load.get(member.id)?.assets.length ?? 0;
    const number = (value: number, member: Member) => (
      <span className={cn(value === 0 && 'text-muted-foreground')}>
        {member.role === 'VIEWER' ? '–' : value}
      </span>
    );
    return [
      {
        id: 'name',
        label: 'Name',
        className: 'min-w-0 flex-[1.6] @max-4xl:flex-[2.4]',
        sort: (a, b) => a.name.localeCompare(b.name),
        render: (member) => (
          <button
            type="button"
            onClick={() => go({ item: member.id })}
            className="flex min-w-0 items-center gap-2.5 rounded-sm text-left pointer-coarse:min-h-11"
          >
            <Face person={member} className="size-7" />
            <span className="truncate font-medium">
              {member.name}
              {member.id === me && (
                <span className="font-normal text-muted-foreground"> (you)</span>
              )}
            </span>
          </button>
        ),
      },
      ...(seesEmails
        ? [
            {
              id: 'email',
              label: 'Email',
              className: 'hidden min-w-0 flex-[2] text-muted-foreground @3xl:flex',
              sort: (a: Member, b: Member) => a.email.localeCompare(b.email),
              render: ({ email }: Member) => <span className="truncate">{email}</span>,
            },
          ]
        : []),
      {
        id: 'role',
        label: 'Role',
        className: 'w-24',
        sort: (a, b) =>
          ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.name.localeCompare(b.name),
        render: (member) => roleLabel(member.role),
      },
      {
        id: 'tasks',
        label: 'Open tasks',
        className: 'hidden w-26 justify-end tabular-nums @xl:flex',
        sort: (a, b) => tasks(a) - tasks(b),
        render: (member) => number(tasks(member), member),
      },
      {
        id: 'assets',
        label: 'Assets',
        className: 'hidden w-22 justify-end tabular-nums @xl:flex',
        sort: (a, b) => assets(a) - assets(b),
        render: (member) => number(assets(member), member),
      },
      {
        id: 'joined',
        label: 'Joined',
        className: 'hidden w-32 justify-end text-muted-foreground tabular-nums @2xl:flex',
        sort: (a, b) => a.joinedAt - b.joinedAt,
        render: ({ joinedAt }) => longDate(joinedAt),
      },
      {
        id: 'actions',
        label: 'Actions',
        isLabelHidden: true,
        className: 'w-11 justify-end pr-0',
        render: (member) => <MemberMenu member={member} />,
      },
    ];
  }, [go, load, me, seesEmails]);
  const current = isInvitations ? undefined : personOf(item);
  return (
    <>
      <PageHeader
        title="Members"
        text={isInvitations ? `${pending} open invitations` : members.length}
        views={
          manages && (
            <Segmented
              label="View"
              value={isInvitations ? 'invitations' : 'members'}
              options={[
                { id: 'members', label: 'Members' },
                { id: 'invitations', label: `Invitations ${pending || ''}`.trim() },
              ]}
              onChange={(id) => go({ view: id === 'members' ? undefined : id, item: undefined })}
            />
          )
        }
        actions={
          manages && (
            <Button size="sm" onClick={() => show({ type: 'invite' })}>
              <UserPlus aria-hidden="true" />
              Invite
            </Button>
          )
        }
      >
        {!isInvitations && (
          <>
            <SearchField
              label={seesEmails ? 'Search names and addresses' : 'Search names'}
              value={search}
              onChange={setSearch}
            />
            <Pick label="Role" value={role} options={FILTER} onChange={setRole} />
          </>
        )}
      </PageHeader>
      <div className="flex min-h-0 flex-1">
        {isInvitations ? (
          <Invitations />
        ) : (
          <DataGrid
            label="Members"
            columns={columns}
            rows={found}
            selected={current?.id}
            onOpen={(member) => go({ item: member.id, replace: item !== undefined })}
            sorting={sorting}
            onSort={setSorting}
            empty={
              <Empty
                title="Nobody matches"
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearch('');
                      setRole('all');
                    }}
                  >
                    Clear the filters
                  </Button>
                }
              />
            }
          />
        )}
        <Panel title={current?.name} onClose={() => go({ item: undefined, replace: true })}>
          {current && <MemberRecord member={current} />}
        </Panel>
      </div>
    </>
  );
}

function MemberMenu({ member }: { member: Member }) {
  const { role, go, me } = useApp();
  const show = useDialog();
  const manages = member.id !== me && canManageRole(role, member.role);
  const transfers = role === 'OWNER' && member.id !== me;
  if (!manages && !transfers) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-11"
          aria-label={`Actions for ${member.name}`}
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => go({ item: member.id })}>Open details</DropdownMenuItem>
        {transfers && (
          <DropdownMenuItem onSelect={() => show({ type: 'transfer', member })}>
            Make owner
          </DropdownMenuItem>
        )}
        {manages && (
          <DropdownMenuItem variant="destructive" onSelect={() => show({ type: 'remove', member })}>
            Remove from workspace
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MemberRecord({ member }: { member: Member }) {
  const { role, me, load, change, may, openTarget, conditionOf, go } = useApp();
  const show = useDialog();
  const work = load.get(member.id);
  const manages = member.id !== me && canManageRole(role, member.role);
  const roles = ROLES.filter(({ id }) => canManageRole(role, id));
  const list = (title: string, items: ReactNode[], none: string) => (
    <section aria-label={title}>
      <SectionTitle count={items.length} className="mb-1">
        {title}
      </SectionTitle>
      {items.length === 0 ? (
        <p className="type-small text-muted-foreground">{none}</p>
      ) : (
        <ul className="-mx-2">{items}</ul>
      )}
    </section>
  );
  const row =
    'type-small flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent pointer-coarse:min-h-11';
  return (
    <Record>
      <header className="flex items-center gap-3 pr-8">
        <Face person={member} className="size-11 text-sm" />
        <div className="min-w-0">
          <h2 className="type-h2 break-words">{member.name}</h2>
          {may('members:view-emails') && (
            <p className="type-small break-all text-muted-foreground">{member.email}</p>
          )}
        </div>
      </header>
      <dl>
        <Fact label="Role">
          {manages ? (
            <Chooser
              label="Role"
              className="w-80"
              value={member.role}
              options={roles.map(({ id, label, text }) => ({
                id,
                label,
                node: (
                  <span className="block py-1">
                    <span className="block font-medium">{label}</span>
                    <span className="type-caption block text-muted-foreground">{text}</span>
                  </span>
                ),
              }))}
              onSelect={(id) => {
                if (id === member.role) return;
                // Viewers lose their work, which nobody should find out later.
                if (id === 'VIEWER') show({ type: 'role', member, role: id });
                else {
                  change(
                    { type: 'set-role', memberId: member.id, role: id as Role },
                    `${member.name} is ${roleLabel(id as Role)} now`,
                  );
                }
              }}
            >
              <button type="button" className={VALUE_BUTTON}>
                {roleLabel(member.role)}
                <span className="type-caption text-brand">Change</span>
              </button>
            </Chooser>
          ) : (
            roleLabel(member.role)
          )}
        </Fact>
        <Fact label="Joined">{longDate(member.joinedAt)}</Fact>
      </dl>
      {member.role === 'VIEWER' ? (
        <p className="type-small max-w-[56ch] text-pretty text-muted-foreground">
          Viewers see everything and cannot receive tasks or assets.
        </p>
      ) : (
        <>
          {list(
            'Open tasks',
            (work?.tasks ?? []).map((task) => (
              <li key={task.id}>
                <button
                  type="button"
                  className={row}
                  onClick={() => openTarget({ screen: 'tasks', item: task.id })}
                >
                  <TaskIcon state={task.state} />
                  <span className="min-w-0 flex-1 truncate">{task.title}</span>
                  <span className="type-caption text-muted-foreground">
                    {TASK_STATES.find(({ id }) => id === task.state)!.label}
                  </span>
                </button>
              </li>
            )),
            'Nothing is assigned.',
          )}
          {list(
            'Assets',
            (work?.assets ?? []).map((asset) => (
              <li key={asset.id}>
                <button
                  type="button"
                  className={row}
                  onClick={() => openTarget({ screen: 'assets', item: asset.id })}
                >
                  <span className="min-w-0 flex-1 truncate">{asset.name}</span>
                  <Finding condition={conditionOf(asset)} hasIcon className="type-caption" />
                </button>
              </li>
            )),
            'Owns no assets.',
          )}
        </>
      )}
      {(manages || (role === 'OWNER' && member.id !== me)) && (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {role === 'OWNER' && (
            <Button variant="outline" onClick={() => show({ type: 'transfer', member })}>
              Make owner
            </Button>
          )}
          {manages && (
            <Button variant="outline" onClick={() => show({ type: 'remove', member })}>
              Remove from workspace
            </Button>
          )}
        </div>
      )}
      {member.id === me && (
        <Button variant="outline" className="self-start" onClick={() => go({ screen: 'account' })}>
          Your account
        </Button>
      )}
    </Record>
  );
}

const RESEND_AFTER = 1;
function Invitations() {
  const { workspace, now, role, change, personOf } = useApp();
  const show = useDialog();
  const [filter, setFilter] = useMemory<'open' | 'all'>('invitations', 'open');
  const [first, rest] = useMemo(() => {
    const isOpen = (entry: Invitation) => invitationStatus(entry, now) === 'PENDING';
    return [
      workspace.invitations.filter(isOpen),
      workspace.invitations.filter((entry) => !isOpen(entry)),
    ];
  }, [workspace.invitations, now]);
  const shown = filter === 'open' ? first : [...first, ...rest];
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Segmented
          label="Which invitations"
          value={filter}
          options={[
            { id: 'open', label: `Open ${first.length}` },
            { id: 'all', label: `All ${first.length + rest.length}` },
          ]}
          onChange={setFilter}
        />
        <p className="type-small text-muted-foreground">
          Invitations end after {INVITATION_DAYS} days. Finished ones stay for the record.
        </p>
      </div>
      {shown.length === 0 ? (
        <Empty
          title="No open invitations"
          action={<Button onClick={() => show({ type: 'invite' })}>Invite member</Button>}
        >
          Invite people by their email address. They accept with an account that has this address.
        </Empty>
      ) : (
        <ul className="border-t">
          {shown.map((entry) => {
            const status = invitationStatus(entry, now);
            const isPending = status === 'PENDING';
            const manages = canManageRole(role, entry.role);
            const delivery = DELIVERY[entry.delivery];
            const isBad = isPending && ['FAILED', 'UNKNOWN'].includes(entry.delivery);
            const canResend = now - entry.sentAt >= RESEND_AFTER;
            const left = entry.sentAt + INVITATION_DAYS * DAY - now;
            return (
              <li
                key={entry.id}
                className="grid items-center gap-x-6 gap-y-1 border-b px-4 py-4 sm:px-6 @3xl/page:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_11rem]"
              >
                <div className="min-w-0">
                  <p className="type-small truncate font-medium">{entry.email}</p>
                  <p className="type-caption text-muted-foreground">
                    {roleLabel(entry.role)}, invited by{' '}
                    {personOf(entry.invitedBy)?.name ?? 'a former member'}, {moment(entry.sentAt)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p
                    className={cn(
                      'type-small',
                      isBad && 'font-medium text-status-warning-foreground',
                      !isPending && 'text-muted-foreground',
                    )}
                  >
                    {isPending
                      ? `${entry.delivery === 'UNKNOWN' ? 'Delivery unknown' : delivery.label}, ends in ${duration(left)}`
                      : INVITATION_STATUS[status]}
                  </p>
                  {isPending && (
                    <p className="type-caption text-pretty text-muted-foreground">
                      {delivery.text}
                    </p>
                  )}
                </div>
                {manages && (isPending || status === 'EXPIRED') ? (
                  <div className="flex gap-2 max-@3xl/page:mt-1 @3xl/page:w-44 @3xl/page:justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-disabled={!canResend}
                      title={canResend ? undefined : 'Possible one minute after the last email'}
                      onClick={() => {
                        if (canResend) {
                          change({ type: 'resend', id: entry.id }, 'Invitation will be sent again');
                        }
                      }}
                    >
                      Send again
                    </Button>
                    {isPending && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          change({ type: 'revoke', id: entry.id }, 'Invitation revoked')
                        }
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                ) : (
                  <span />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
