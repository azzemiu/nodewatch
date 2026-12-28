import { FastForward, RotateCcw, StepForward, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CONCEPTS } from '../shared/use-app';
import { PREVIEW_STATES, type Screen, UnifiedStore, useAddress, useApp } from './app';
import { AssetsPage } from './assets';
import { SCENARIOS } from './generate';
import { InboxPage } from './inbox';
import { IncidentsPage } from './incidents';
import { MembersPage } from './members';
import { clock, type Role, ROLES } from './model';
import { NotificationsPage } from './notifications';
import { NoWorkspace, OverviewPage } from './overview';
import { Empty } from './parts';
import { AccountPage, SettingsPage, WorkspacesPage } from './settings';
import { PageHeader, Shell } from './shell';
import { TasksPage } from './tasks';
import './unified.css';

const PAGES: Record<Screen, () => ReactNode> = {
  overview: OverviewPage,
  inbox: InboxPage,
  notifications: NotificationsPage,
  incidents: IncidentsPage,
  assets: AssetsPage,
  tasks: TasksPage,
  members: MembersPage,
  settings: SettingsPage,
  workspaces: WorkspacesPage,
  account: AccountPage,
};
const TITLES: Record<Screen, string> = {
  overview: 'Overview',
  inbox: 'For you',
  notifications: 'Notifications',
  incidents: 'Incidents',
  assets: 'Assets',
  tasks: 'Tasks',
  members: 'Members',
  settings: 'Settings',
  workspaces: 'Workspaces',
  account: 'Your account',
};

/** The fourth concept, which joins the other three. */
export function Unified() {
  const { scenario } = useAddress();
  return (
    <UnifiedStore key={scenario} scenario={scenario}>
      <Content />
    </UnifiedStore>
  );
}
function Content() {
  const { isClean } = useApp();
  return (
    <>
      {!isClean && <PreviewBar />}
      <Shell>
        <Current />
      </Shell>
    </>
  );
}

function Current() {
  const { screen, state, workspace, hasWorkspace, go } = useApp();
  const Page = PAGES[screen];
  const isPersonal = screen === 'workspaces' || screen === 'account';
  if (!hasWorkspace && !isPersonal) return <NoWorkspace />;
  if (state === 'loading') return <Loading title={TITLES[screen]} />;
  if (state === 'error' || state === 'denied') {
    const isDenied = state === 'denied';
    return (
      <>
        <PageHeader title={TITLES[screen]} />
        <div role="alert">
          <Empty
            title={isDenied ? 'You have no access to this page' : 'This page could not be loaded'}
            action={
              isDenied ? (
                <Button onClick={() => go({ screen: 'workspaces', state: 'ready' })}>
                  Open your workspaces
                </Button>
              ) : (
                <Button onClick={() => go({ state: 'ready', replace: true })}>Try again</Button>
              )
            }
          >
            {isDenied
              ? 'Your role changed or you were removed from the workspace. An admin can tell you more.'
              : 'The server did not answer. Your services are still being checked.'}
          </Empty>
        </div>
      </>
    );
  }
  return (
    <>
      {state === 'stale' && !isPersonal && (
        <p
          role="status"
          className="type-small flex shrink-0 flex-wrap items-center gap-x-3 border-b border-status-warning-border bg-status-warning-background px-4 py-1.5 text-status-warning-foreground sm:px-5"
        >
          <span>The connection is lost. You see the state of {clock(-4)}.</span>
          <button
            type="button"
            className="rounded-sm font-medium underline underline-offset-4 pointer-coarse:py-2"
            onClick={() => go({ state: 'ready', replace: true })}
          >
            Try again
          </button>
        </p>
      )}
      {/* Another workspace starts with new drafts. */}
      <Page key={`${workspace.id}-${screen}`} />
    </>
  );
}

function Loading({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <div role="status" className="flex flex-col gap-3 px-4 py-4 sm:px-5">
        <span className="sr-only">Loading</span>
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="flex items-center gap-3">
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className="h-4" style={{ width: `${46 - ((index * 7) % 23)}%` }} />
            <Skeleton className="ml-auto h-4 w-20" />
          </div>
        ))}
      </div>
    </>
  );
}

const STATE_NAMES = {
  ready: 'Ready',
  loading: 'Loading',
  error: 'Error',
  denied: 'No access',
  stale: 'Old data',
};
/** Not a part of the design. It looks different from the application on purpose. */
function PreviewBar() {
  const { screen, scenario, state, role, go, dispatch, hasWorkspace } = useApp();
  // A key only for the reset, because the store starts again without a new address.
  const [resets, setResets] = useState(0);
  const button =
    'inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1.5 rounded-sm px-2 transition-colors hover:bg-background/15 aria-pressed:bg-background aria-pressed:text-foreground pointer-coarse:h-9 pointer-coarse:min-w-9';
  const select =
    'h-7 shrink-0 rounded-sm border border-background/30 bg-foreground px-1.5 text-background pointer-coarse:h-9';
  return (
    <div
      key={resets}
      role="region"
      aria-label="Preview controls"
      className="preview-bar flex h-10 items-center gap-1.5 overflow-x-auto bg-foreground px-2 text-xs text-background"
    >
      <Link to="/dev/concepts" className={button}>
        Concepts
      </Link>
      <span className="flex" role="group" aria-label="Concept">
        {CONCEPTS.map(({ id, name }) => (
          <Link
            key={id}
            to={`/dev/concepts/${id}/${['incidents', 'assets', 'tasks', 'members', 'settings'].includes(screen) ? screen : 'overview'}`}
            aria-label={name}
            aria-current={id === '4' ? 'page' : undefined}
            className={`${button} aria-[current]:bg-background aria-[current]:text-foreground`}
          >
            {id}
            {id === '4' && <span className="max-md:hidden">{name}</span>}
          </Link>
        ))}
      </span>
      <select
        aria-label="Sample data"
        value={scenario}
        onChange={({ target }) =>
          go({
            scenario: target.value as typeof scenario,
            screen: target.value === 'none' ? 'overview' : screen,
            replace: true,
          })
        }
        className={`${select} ml-auto`}
      >
        {SCENARIOS.map(({ id, label, text }) => (
          <option key={id} value={id}>
            {label}: {text}
          </option>
        ))}
      </select>
      {hasWorkspace && (
        <>
          <select
            aria-label="Your role"
            value={role}
            onChange={({ target }) =>
              dispatch({ type: 'preview-role', role: target.value as Role })
            }
            className={select}
          >
            {ROLES.map(({ id, label }) => (
              <option key={id} value={id}>
                As {label.toLowerCase()}
              </option>
            ))}
          </select>
          <select
            aria-label="State of the page"
            value={state}
            onChange={({ target }) => go({ state: target.value as typeof state, replace: true })}
            className={select}
          >
            {PREVIEW_STATES.map((id) => (
              <option key={id} value={id}>
                {STATE_NAMES[id]}
              </option>
            ))}
          </select>
          <button
            type="button"
            title="Adds the results of one minute"
            onClick={() => dispatch({ type: 'next-check' })}
            className={button}
          >
            <StepForward aria-hidden="true" className="size-3.5" />
            Next check
          </button>
          <button
            type="button"
            aria-label="Three checks at once"
            title="Three checks at once. Opens an incident, or confirms a recovery"
            onClick={() => {
              for (let turn = 0; turn < 3; turn++) dispatch({ type: 'next-check' });
            }}
            className={button}
          >
            <FastForward aria-hidden="true" className="size-3.5" />
          </button>
        </>
      )}
      <button
        type="button"
        onClick={() => {
          dispatch({ type: 'reset', scenario });
          setResets(resets + 1);
        }}
        className={button}
      >
        <RotateCcw aria-hidden="true" className="size-3.5" />
        Reset
      </button>
      <button
        type="button"
        aria-label="Hide the preview controls"
        title="Hide. The sidebar and the account menu bring them back"
        onClick={() => go({ clean: true, replace: true })}
        className={button}
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  );
}
