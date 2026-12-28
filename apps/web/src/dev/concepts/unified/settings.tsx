import { type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { useMedia } from '../shared/use-media';
import { useApp } from './app';
import { Appearance } from './appearance';
import { Field, useDialog } from './dialogs';
import { MY_PROFILE } from './generate';
import {
  DAY,
  duration,
  FAILURES_TO_OPEN,
  longDate,
  PERMISSIONS,
  plural,
  roleLabel,
  ROLES,
  SUCCESSES_TO_RECOVER,
  type Workspace,
} from './model';
import { Empty, Fact, Face, HealthIcon, Planned } from './parts';
import { ActivityList } from './records';
import { PageHeader } from './shell';
import { canRestore, myRole } from './store';
import { useWorkspaceHealth } from './switcher';

const CATEGORIES = [
  { id: 'general', label: 'General' },
  { id: 'roles', label: 'Roles and permissions' },
  { id: 'monitoring', label: 'Monitoring' },
  { id: 'activity', label: 'Activity history' },
  { id: 'danger', label: 'Danger zone' },
  // Everything that does not work yet stands in one place, apart from what does.
  { id: 'planned', label: 'Planned' },
] as const;
type Category = (typeof CATEGORIES)[number]['id'];
/** Addresses of earlier pages that are now parts of others. */
const MOVED: Record<string, Category> = {
  notifications: 'planned',
  integrations: 'planned',
  security: 'planned',
};

export function SettingsPage() {
  const { view = 'general', go, may, workspace } = useApp();
  const isWide = useMedia('(min-width: 60rem)');
  const current: Category =
    CATEGORIES.find(({ id }) => id === view)?.id ?? MOVED[view] ?? 'general';
  return (
    <>
      <PageHeader
        title="Settings"
        text={may('workspace:manage') ? workspace.name : `${workspace.name}, view only`}
      />
      <div className={cn('flex min-h-0 flex-1', !isWide && 'flex-col')}>
        <nav
          aria-label="Settings"
          className={cn(
            isWide
              ? 'nw-settings-nav flex shrink-0 flex-col gap-0.5 border-r p-3'
              : 'nw-tools flex shrink-0 overflow-x-auto border-b px-3 py-1.5',
          )}
        >
          {CATEGORIES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-current={id === current ? 'page' : undefined}
              onClick={(event) => {
                event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
                go({ view: id === 'general' ? undefined : id });
              }}
              className={cn(
                'nw-nav type-small flex shrink-0 items-center rounded-md px-3 text-left whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground aria-[current]:bg-accent aria-[current]:font-medium aria-[current]:text-foreground',
                isWide && id === 'planned' && 'mt-3',
              )}
            >
              {label}
            </button>
          ))}
          {isWide && (
            <button
              type="button"
              onClick={() => go({ screen: 'account' })}
              className="type-caption mt-auto rounded-md px-3 py-2 text-left text-pretty text-muted-foreground hover:bg-accent/60 hover:text-foreground"
            >
              Theme, density and password belong to{' '}
              <span className="font-medium text-foreground">your account</span>.
            </button>
          )}
        </nav>
        <div key={current} className="min-w-0 flex-1 overflow-y-auto">
          <div className="nw-settings">{CONTENT[current]()}</div>
        </div>
      </div>
    </>
  );
}
const CONTENT: Record<Category, () => ReactNode> = {
  general: () => <General />,
  roles: () => <Roles />,
  monitoring: () => <Monitoring />,
  activity: () => <History />,
  danger: () => <Danger />,
  planned: () => (
    <>
      <p className="type-small max-w-[64ch] text-pretty text-muted-foreground">
        Nothing on this page works yet. It shows where these settings will be.
      </p>
      <Notifications />
      <Integrations />
      <Security />
      <Defaults />
    </>
  ),
};

function Section({
  title,
  text,
  isPlanned = false,
  isWide = false,
  children,
}: {
  title: string;
  text?: ReactNode;
  isPlanned?: boolean;
  /** For tables, which need all of the width. */
  isWide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      data-wide={isWide || undefined}
      className="nw-section border-b last:border-0"
    >
      <div>
        <h2 className="type-h3 flex items-center gap-2">
          {title}
          {isPlanned && <Planned />}
        </h2>
        {text && (
          <p className="type-small mt-0.5 max-w-[64ch] text-pretty text-muted-foreground">{text}</p>
        )}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function General() {
  const { workspace, change, may, go } = useApp();
  const [name, setName] = useState(workspace.name);
  const [error, setError] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const manages = may('workspace:manage');
  const owner = workspace.members.find(({ role }) => role === 'OWNER');
  const isSame = name.trim() === workspace.name;
  return (
    <>
      <Section title="Workspace">
        <form
          noValidate
          className="flex max-w-md flex-col items-start gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const next = name.trim();
            if (!next) return setError('Give the workspace a name');
            if (next.length > 100) return setError('Use at most 100 characters');
            if (isSame || isBusy) return;
            setBusy(true);
            setTimeout(() => {
              setBusy(false);
              change({ type: 'rename', name: next }, 'Name saved');
            }, 350);
          }}
        >
          <div className="w-full">
            <Field
              label="Name"
              hint={manages ? undefined : 'Admins and the owner can change it.'}
              error={error}
            >
              {(props) => (
                <Input
                  {...props}
                  value={name}
                  readOnly={!manages}
                  onChange={({ target }) => {
                    setName(target.value);
                    setError(undefined);
                  }}
                />
              )}
            </Field>
          </div>
          {manages && (
            <div className="flex gap-2">
              <Button type="submit" isLoading={isBusy} aria-disabled={isSame}>
                Save name
              </Button>
              {!isSame && !isBusy && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setName(workspace.name);
                    setError(undefined);
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>
          )}
        </form>
      </Section>
      <Section title="About">
        <dl className="max-w-md">
          <Fact label="Owner">{owner?.name}</Fact>
          <Fact label="Created">{longDate(workspace.createdAt)}</Fact>
          <Fact label="Members">{workspace.members.length} of at most 200</Fact>
          <Fact label="Assets">{workspace.assets.length.toLocaleString('en-GB')}</Fact>
        </dl>
        <Button variant="outline" className="mt-3" onClick={() => go({ screen: 'workspaces' })}>
          All your workspaces
        </Button>
      </Section>
    </>
  );
}

const ALLOWED = [
  ['See everything in the workspace', 'workspace:view'],
  ['Acknowledge and resolve incidents', 'incidents:respond'],
  ['Work on tasks and write comments', 'tasks:write'],
  ['Own assets and receive tasks', 'work:receive'],
  ['Add and edit assets and checks', 'assets:manage'],
  ['See email addresses', 'members:view-emails'],
  ['Invite, change and remove members and viewers', 'members:manage'],
  ['Rename the workspace', 'workspace:manage'],
  ['Manage admins', 'admins:manage'],
  ['Transfer the ownership', 'ownership:transfer'],
  ['Delete and restore the workspace', 'workspace:delete'],
] as const;
function Roles() {
  const { workspace, role, go } = useApp();
  return (
    <>
      <Section
        title="What each role may do"
        isWide
        text={`Your role is ${roleLabel(role)}. Roles are the same in every workspace and cannot be changed.`}
      >
        <div className="overflow-x-auto">
          <table className="type-small w-full">
            <thead className="text-left">
              <tr className="border-b">
                <th className="py-2 pr-4 font-normal text-muted-foreground">Permission</th>
                {ROLES.map(({ id, label }) => (
                  <th
                    key={id}
                    className="w-13 py-2 text-center font-medium max-sm:type-caption sm:w-20"
                  >
                    {label}
                    <span className="type-caption block font-normal text-muted-foreground tabular-nums">
                      {workspace.members.filter((member) => member.role === id).length}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ALLOWED.map(([text, permission]) => (
                <tr key={permission} className="border-b last:border-0">
                  <th scope="row" className="py-2 pr-4 text-left font-normal">
                    {text}
                  </th>
                  {ROLES.map(({ id }) => {
                    const isAllowed = PERMISSIONS[id].includes(permission);
                    return (
                      <td key={id} className="py-2 text-center">
                        {isAllowed ? 'Yes' : <span className="text-muted-foreground">No</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button variant="outline" className="mt-4" onClick={() => go({ screen: 'members' })}>
          Open members
        </Button>
      </Section>
      <Section title="What protects this workspace">
        <ul className="type-small max-w-[64ch] list-disc space-y-1.5 pl-5">
          <li>Only accounts with a verified email address can join.</li>
          <li>Transfer, deletion and restoring need the password again.</li>
          <li>Somebody who is removed loses access with the next request.</li>
        </ul>
      </Section>
    </>
  );
}

function Monitoring() {
  const { counts, workspace, go } = useApp();
  const monitored = workspace.assets.length - counts.NONE;
  return (
    <>
      <Section
        title="When an incident opens and ends"
        text="The same for all services, so that everybody knows what an incident means."
      >
        <dl className="max-w-lg">
          <Fact label="Opens after">{FAILURES_TO_OPEN} failed checks in a row</Fact>
          <Fact label="Recovers after">{SUCCESSES_TO_RECOVER} successful checks in a row</Fact>
          <Fact label="Ends when">Somebody writes down the outcome</Fact>
        </dl>
      </Section>
      <Section title="Coverage">
        <p className="type-small">
          {monitored.toLocaleString('en-GB')} of {plural(workspace.assets.length, 'asset')} are
          monitored{counts.PAUSED > 0 && `, and ${counts.PAUSED} of them are paused`}.
        </p>
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => go({ screen: 'assets', view: 'groups', group: 'monitoring' })}
        >
          Show assets by monitoring
        </Button>
      </Section>
    </>
  );
}

function Defaults() {
  return (
    <Section
      title="Defaults for new checks"
      isPlanned
      text="Interval, timeout and expected status could be set once here instead of for every asset."
    >
      <dl className="max-w-lg">
        <Fact label="Interval">Every minute</Fact>
        <Fact label="Timeout">5 seconds</Fact>
        <Fact label="Expects">Status 200</Fact>
      </dl>
    </Section>
  );
}

const TOPICS = [
  ['Outages of assets that you own', true],
  ['Outages of all assets', false],
  ['Recoveries', true],
  ['Work that is given to you', true],
  ['Mentions', true],
  ['Tasks that are due', false],
] as const;
function Notifications() {
  const { may } = useApp();
  const [isOn, setOn] = useState(() => TOPICS.map(([, value]) => value));
  return (
    <Section
      title="Email for you"
      isPlanned
      text="The switches work in this prototype and change nothing else. In the product, everything also appears in the list of notifications."
    >
      <ul className="-my-3 max-w-lg divide-y">
        {TOPICS.map(([label], index) => (
          <li key={label}>
            <Label className="flex min-h-12 items-center justify-between gap-4 font-normal">
              {label}
              <Switch
                checked={isOn[index]}
                onCheckedChange={(value) =>
                  setOn(isOn.map((old, place) => (place === index ? value : old)))
                }
              />
            </Label>
          </li>
        ))}
      </ul>
      {may('workspace:manage') && (
        <p className="type-small mt-4 max-w-[60ch] text-pretty text-muted-foreground">
          Rules for the whole team, such as who is told when nobody responds, belong here as well.
          They need on-call times first.
        </p>
      )}
    </Section>
  );
}

function Integrations() {
  const show = useDialog();
  return (
    <Section
      title="Send events to other tools"
      isPlanned
      text="Nothing can be connected yet. These are the first candidates."
    >
      <ul className="max-w-2xl -my-4 divide-y">
        {[
          ['Webhook', 'Sends a request when an incident opens, recovers or is resolved.'],
          ['Chat', 'Posts outages to a channel, with a button to acknowledge them.'],
          ['Host agent', 'Reports memory, disks and services of a server from the inside.'],
        ].map(([name, text]) => (
          <li key={name} className="flex items-center justify-between gap-4 py-3">
            <span>
              <span className="type-h4 block">{name}</span>
              <span className="type-small text-muted-foreground">{text}</span>
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => show({ type: 'unavailable', what: 'Connecting other tools' })}
            >
              Connect
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Security() {
  const show = useDialog();
  return (
    <>
      <Section
        title="Second factor"
        isPlanned
        text="Members would confirm each sign-in with a second device."
      >
        <Button
          variant="outline"
          onClick={() => show({ type: 'unavailable', what: 'The second factor' })}
        >
          Require it
        </Button>
      </Section>
    </>
  );
}

function History() {
  const { workspace } = useApp();
  const [count, setCount] = useState(40);
  if (workspace.activity.length === 0) {
    return <Empty title="Nothing has happened yet" className="px-0" />;
  }
  return (
    <Section
      title="Activity history"
      isWide
      text="Who changed what, and what Nodewatch did by itself. Entries cannot be changed or deleted."
    >
      <ActivityList items={workspace.activity.slice(0, count)} />
      {workspace.activity.length > count && (
        <Button variant="outline" className="mt-3" onClick={() => setCount(count + 40)}>
          Show older entries
        </Button>
      )}
    </Section>
  );
}

function Danger() {
  const { role, may } = useApp();
  const show = useDialog();
  const row = (title: string, text: string, action: ReactNode) => (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
      <span className="min-w-56 flex-1">
        <span className="type-h4 block">{title}</span>
        <span className="type-small block max-w-[60ch] text-pretty text-muted-foreground">
          {text}
        </span>
      </span>
      {action}
    </li>
  );
  return (
    <Section title="Danger zone">
      <ul className="max-w-3xl -my-4 divide-y">
        {row(
          'Leave the workspace',
          role === 'OWNER'
            ? 'The owner cannot leave. Transfer the ownership first.'
            : 'You lose access at once. Your open tasks and assets will have nobody.',
          role !== 'OWNER' && (
            <Button variant="outline" onClick={() => show({ type: 'leave' })}>
              Leave
            </Button>
          ),
        )}
        {row(
          'Transfer the ownership',
          may('ownership:transfer')
            ? 'Another member becomes the owner, and you become an admin.'
            : 'Only the owner can do this.',
          may('ownership:transfer') && (
            <Button variant="outline" onClick={() => show({ type: 'transfer' })}>
              Transfer
            </Button>
          ),
        )}
        {row(
          'Delete the workspace',
          may('workspace:delete')
            ? 'Everybody loses access at once. You can restore it for 30 days.'
            : 'Only the owner can do this.',
          may('workspace:delete') && (
            <Button variant="destructive" onClick={() => show({ type: 'delete-workspace' })}>
              Delete workspace
            </Button>
          ),
        )}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// About the person, not about a workspace

function WorkspaceRow({ workspace }: { workspace: Workspace }) {
  const { go, workspace: current } = useApp();
  const { health, text } = useWorkspaceHealth(workspace);
  return (
    <li>
      <button
        type="button"
        onClick={() => go({ ws: workspace.id, screen: 'overview' })}
        className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-3 rounded-md px-3 py-3 text-left transition-colors hover:bg-accent/60"
      >
        <HealthIcon health={health} />
        <span className="min-w-0 flex-1">
          <span className="type-h4 block truncate">{workspace.name}</span>
          <span className="type-small block text-muted-foreground">
            {text}, {plural(workspace.members.length, 'person', 'people')}
          </span>
        </span>
        <span className="type-small text-right text-muted-foreground">
          {roleLabel(myRole(workspace))}
          {current.id === workspace.id && (
            <span className="type-caption block text-brand">Open now</span>
          )}
        </span>
      </button>
    </li>
  );
}

/** Only for the address of the account. Nobody else can accept them. */
export function Offers() {
  const { world, dispatch, go } = useApp();
  return (
    <ul className="-my-4 divide-y">
      {world.received.map((offer) => (
        <li
          key={offer.id}
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4"
        >
          <span className="min-w-56 flex-1">
            <span className="type-h4 block">{offer.workspace.name}</span>
            <span className="type-small block text-muted-foreground">
              As {roleLabel(offer.role)}, for {MY_PROFILE.email}
            </span>
          </span>
          <span className="flex gap-2">
            <Button
              onClick={() => {
                dispatch({ type: 'answer', id: offer.id, accept: true });
                go({ ws: offer.workspace.id, screen: 'overview' });
              }}
            >
              Accept
            </Button>
            <Button
              variant="outline"
              onClick={() => dispatch({ type: 'answer', id: offer.id, accept: false })}
            >
              Decline
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function WorkspacesPage() {
  const { world, workspaces, now } = useApp();
  const show = useDialog();
  const deleted = world.workspaces.filter(
    (entry) => canRestore(entry, now) && myRole(entry) === 'OWNER',
  );
  return (
    <>
      <PageHeader
        title="Workspaces"
        text={workspaces.length}
        actions={
          <Button size="sm" onClick={() => show({ type: 'create-workspace' })}>
            Create workspace
          </Button>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="nw-settings">
          {world.received.length > 0 && (
            <Section title="Invitations for you">
              <Offers />
            </Section>
          )}
          <Section title="Your workspaces">
            {workspaces.length === 0 ? (
              <p className="type-small text-muted-foreground">
                You are not in a workspace yet. Create one, or ask your team for an invitation.
              </p>
            ) : (
              <ul className="-my-4 divide-y">
                {workspaces.map((entry) => (
                  <WorkspaceRow key={entry.id} workspace={entry} />
                ))}
              </ul>
            )}
          </Section>
          {deleted.length > 0 && (
            <Section title="Deleted" text="Only you as the owner see them here.">
              <ul className="-my-4 divide-y">
                {deleted.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4"
                  >
                    <span className="min-w-56 flex-1">
                      <span className="type-h4 block">{entry.name}</span>
                      <span className="type-small block text-muted-foreground">
                        Can be restored for {duration(entry.deletedAt! + 30 * DAY - now)}
                      </span>
                    </span>
                    <Button
                      variant="outline"
                      onClick={() => show({ type: 'restore', workspace: entry })}
                    >
                      Restore
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}

export function AccountPage() {
  const show = useDialog();
  return (
    <>
      <PageHeader title="Your account" text="The same in all workspaces" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="nw-settings">
          <Section title="Profile">
            <div className="flex items-center gap-4">
              <Face person={MY_PROFILE} className="size-12 text-base" />
              <dl className="flex-1">
                <Fact label="Name">{MY_PROFILE.name}</Fact>
                <Fact label="Email">
                  <span className="min-w-0 break-all">{MY_PROFILE.email}, verified</span>
                </Fact>
              </dl>
            </div>
          </Section>
          <Section
            title="Appearance"
            text="For you alone, on this device. Your team keeps its own choice."
          >
            <Appearance />
          </Section>
          <Section title="Password" text="A new password ends all sessions on all devices.">
            <Button
              variant="outline"
              onClick={() => show({ type: 'unavailable', what: 'Changing the password' })}
            >
              Change password
            </Button>
          </Section>
        </div>
      </div>
    </>
  );
}
