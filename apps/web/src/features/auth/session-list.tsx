import type { SessionResponse } from '@nodewatch/shared';
import { RoomyButton } from '@/components/shared/roomy-button';
import { CircleHelp, Laptop, Smartphone, Tablet } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { OutdatedList, RowsPlaceholder } from '@/components/shared/list-states';
import { Panel } from '@/components/shared/app-page';
import { SettingsRow } from '@/components/shared/settings-layout';
import { ErrorState } from '@/components/shared/states';
import { describeError } from '@/lib/describe-error';
import { formatMoment } from '@/lib/format-day';
import { useFailure } from '@/lib/use-failure';
import { describeDevice, kindOfDevice } from './describe-device';
import {
  useRevokeSession,
  useSessions,
  useSignOutEverywhere,
  useSignOutOthers,
} from './use-account-actions';

const DEVICES = {
  computer: { Icon: Laptop, label: 'Computer' },
  phone: { Icon: Smartphone, label: 'Phone' },
  tablet: { Icon: Tablet, label: 'Tablet' },
  unknown: { Icon: CircleHelp, label: 'Unknown device' },
};

/** This session first, and the others as the API sorts them, by their last activity. */
const currentFirst = (sessions: readonly SessionResponse[]) => [
  ...sessions.filter(({ isCurrent }) => isCurrent),
  ...sessions.filter(({ isCurrent }) => !isCurrent),
];

/** Where the account is signed in. */
export function SessionList() {
  const { data, error, isFetching, refetch } = useSessions();
  const revoke = useRevokeSession();
  const [chosen, setChosen] = useState<string>();
  const top = useRef<HTMLDivElement>(null);
  const retry = { onRetry: () => void refetch(), isRetrying: isFetching };
  const signOut = async ({ id }: SessionResponse) => {
    setChosen(id);
    // The button disappears together with its row.
    if (await revoke.run(id)) top.current?.focus({ preventScroll: true });
  };
  return (
    <div ref={top} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      <Panel className="overflow-hidden">
        {!data ? (
          error ? (
            <ErrorState title="Your sessions could not be loaded" {...retry}>
              {describeError(error)}
            </ErrorState>
          ) : (
            <RowsPlaceholder label="Loading your sessions…" />
          )
        ) : (
          <ul className="divide-y">
            {currentFirst(data).map((session) => {
              const device = describeDevice(session.userAgent);
              const { Icon, label } = DEVICES[kindOfDevice(session.userAgent) ?? 'unknown'];
              return (
                <li
                  key={session.id}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 basis-52 items-start gap-3">
                    <Icon
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    />
                    <div className="min-w-0">
                      <p className="type-small font-medium wrap-anywhere">
                        <span className="sr-only">{label}: </span>
                        {device}
                        {session.isCurrent && (
                          <span className="font-normal text-muted-foreground"> · This session</span>
                        )}
                      </p>
                      <p className="type-caption text-muted-foreground">
                        Signed in {formatMoment(session.createdAt)}. Last active{' '}
                        {formatMoment(session.lastActivityAt)}.
                      </p>
                    </div>
                  </div>
                  {!session.isCurrent && (
                    <RoomyButton
                      variant="outline"
                      size="sm"
                      aria-label={`Sign out ${device}, signed in ${formatMoment(session.createdAt)}`}
                      isLoading={revoke.isPending && chosen === session.id}
                      onClick={() => void signOut(session)}
                    >
                      Sign out
                    </RoomyButton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {data && Boolean(error) && <OutdatedList {...retry}>{describeError(error)}</OutdatedList>}
      <p role="alert" className="type-small text-destructive empty:hidden">
        {revoke.isPending ? undefined : describeError(revoke.error)}
      </p>
    </div>
  );
}

const countSessions = (count: number) => `${count} other session${count === 1 ? '' : 's'}`;

/** What can be done with several sessions at once. */
export function SessionActions() {
  return (
    <Panel>
      <ul className="divide-y">
        <SignOutOthers />
        <SignOutEverywhere />
      </ul>
    </Panel>
  );
}

function SignOutOthers() {
  const { data } = useSessions();
  const others = data?.filter(({ isCurrent }) => !isCurrent) ?? [];
  const [isOpen, setOpen] = useState(false);
  const signOut = useSignOutOthers((count) => {
    setOpen(false);
    toast.success(
      count === undefined
        ? 'All other sessions were signed out'
        : count === 0
          ? 'There was no other session left'
          : `${countSessions(count)} ${count === 1 ? 'was' : 'were'} signed out`,
    );
  });
  const failure = useFailure(signOut.error);
  const { isUnknown } = signOut;
  return (
    <>
      <SettingsRow
        title="Other sessions"
        text={
          !data
            ? 'Keeps you signed in here, and signs you out everywhere else.'
            : others.length === 0
              ? 'You are only signed in here.'
              : `You have ${countSessions(others.length)}. Signing out there keeps you signed in here.`
        }
        action={
          (others.length > 0 || isUnknown) && (
            <RoomyButton
              variant="outline"
              onClick={() => {
                signOut.reset();
                setOpen(true);
              }}
            >
              Sign out all other sessions
            </RoomyButton>
          )
        }
      />
      <ConfirmDialog
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        title="Sign out all other sessions?"
        action={isUnknown ? 'Check the result' : 'Sign out other sessions'}
        pendingAction={isUnknown ? 'Checking…' : 'Signing out…'}
        isPending={signOut.isPending}
        isBlocked={failure.seconds > 0}
        problem={failure.text}
        onConfirm={() => {
          if (isUnknown) signOut.lookAgain();
          else
            signOut.run(
              others.map(({ id }) => id),
              undefined,
            );
        }}
      >
        <p>You stay signed in here. All other browsers and devices are signed out at once.</p>
        <p>To use Nodewatch there again, you sign in with your password.</p>
      </ConfirmDialog>
    </>
  );
}

function SignOutEverywhere() {
  const [isOpen, setOpen] = useState(false);
  const signOut = useSignOutEverywhere();
  const failure = useFailure(signOut.error);
  return (
    <>
      <SettingsRow
        title="All sessions"
        text="Also ends this session. You then sign in again."
        action={
          <RoomyButton
            variant="outline"
            onClick={() => {
              signOut.reset();
              setOpen(true);
            }}
          >
            Sign out everywhere
          </RoomyButton>
        }
      />
      <ConfirmDialog
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        title="Sign out everywhere?"
        action="Sign out everywhere"
        pendingAction="Signing out…"
        isPending={signOut.isPending}
        isBlocked={failure.seconds > 0}
        problem={failure.text}
        onConfirm={() => void signOut.run()}
      >
        <p>
          This ends all sessions of your account, also the one in this browser. You then sign in
          again with your password.
        </p>
      </ConfirmDialog>
    </>
  );
}
