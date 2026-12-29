import type { MemberResponse } from '@nodewatch/shared';
import { UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { AppPage } from '@/components/shared/app-page';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { InvitationsView } from '@/features/invitations/invitations-view';
import { InviteDialog } from '@/features/invitations/invite-dialog';
import { LeaveDialog, RemoveDialog, RoleDialog } from '@/features/members/member-dialogs';
import { MembersView } from '@/features/members/members-view';
import { usePageTitle } from '@/lib/use-page-title';
import { useCurrentWorkspace } from '@/lib/workspaces/current-workspace';
import { parseWorkspaceId } from '@/lib/workspaces/use-workspaces';

/** As high as other controls, together with the frame of the list. */
const TAB = 'h-7.5 px-3 pointer-coarse:h-11';

/** Marks details that were opened from the list, and not by a link. */
const OPENED_HERE = 'opened-from-list';

type Dialog =
  { type: 'role' | 'remove'; member: MemberResponse } | { type: 'invite' } | { type: 'leave' };

/** Who has access to the workspace, and who was invited. */
export function MembersPage() {
  usePageTitle('Members');
  const { workspace, may } = useCurrentWorkspace();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const manages = may('members:manage');
  const isInvitations = manages && params.get('view') === 'invitations';

  // Each opening is a new dialog, without the entries and errors of the last one.
  const [dialog, setDialog] = useState<{ key: number; isOpen: boolean; content?: Dialog }>({
    key: 0,
    isOpen: false,
  });
  const show = (content: Dialog) =>
    setDialog(({ key }) => ({ key: key + 1, isOpen: true, content }));
  const close = () => setDialog((before) => ({ ...before, isOpen: false }));

  const openView = (view: string) =>
    setParams(view === 'invitations' ? { view } : {}, { replace: true });
  const opened = params.get('member');
  const { state } = useLocation() as { state: unknown };
  // Two quick attempts to close must not go back twice.
  const isLeaving = useRef(false);
  useEffect(() => {
    isLeaving.current = false;
  }, [opened]);
  const openMember = (id: string | undefined) => {
    if (id !== undefined) setParams({ member: id }, { state: OPENED_HERE });
    else if (opened !== null && !isLeaving.current) {
      isLeaving.current = true;
      // Like the button of the browser, so that the history has the list only once.
      if (state === OPENED_HERE) void navigate(-1);
      else setParams({}, { replace: true });
    }
  };

  const { content, key, isOpen } = dialog;
  const dialogProps = { isOpen, onClose: close };
  const members = (
    <MembersView
      memberId={isInvitations ? undefined : parseWorkspaceId(opened ?? undefined)}
      onOpen={openMember}
      onChangeRole={(member) => show({ type: 'role', member })}
      onRemove={(member) => show({ type: 'remove', member })}
      onLeave={() => show({ type: 'leave' })}
      onInvite={manages ? () => show({ type: 'invite' }) : undefined}
    />
  );
  return (
    <>
      <AppPage
        title="Members"
        description={`Everybody who has access to ${workspace.name}.`}
        actions={
          <>
            <Button
              variant="outline"
              className="pointer-coarse:h-11"
              onClick={() => show({ type: 'leave' })}
            >
              Leave workspace
            </Button>
            {manages && (
              <Button className="pointer-coarse:h-11" onClick={() => show({ type: 'invite' })}>
                <UserPlus aria-hidden="true" />
                Invite
              </Button>
            )}
          </>
        }
      >
        {manages ? (
          <Tabs
            value={isInvitations ? 'invitations' : 'members'}
            onValueChange={openView}
            className="gap-4"
          >
            {/* Large text needs two lines on a phone. */}
            <TabsList aria-label="View" className="h-auto! max-w-full flex-wrap">
              <TabsTrigger value="members" className={TAB}>
                Members
              </TabsTrigger>
              <TabsTrigger value="invitations" className={TAB}>
                Invitations
              </TabsTrigger>
            </TabsList>
            {/* Stays, so that the search and the loaded rows are there on the way back. */}
            <TabsContent value="members" forceMount hidden={isInvitations}>
              {members}
            </TabsContent>
            <TabsContent value="invitations">
              <InvitationsView onInvite={() => show({ type: 'invite' })} />
            </TabsContent>
          </Tabs>
        ) : (
          members
        )}
      </AppPage>
      {content?.type === 'role' && (
        <RoleDialog key={key} member={content.member} {...dialogProps} />
      )}
      {content?.type === 'remove' && (
        <RemoveDialog
          key={key}
          member={content.member}
          {...dialogProps}
          onDone={() => openMember(undefined)}
        />
      )}
      {content?.type === 'invite' && manages && (
        <InviteDialog key={key} {...dialogProps} onShow={() => openView('invitations')} />
      )}
      {content?.type === 'leave' && (
        <LeaveDialog
          key={key}
          {...dialogProps}
          // Leads to another workspace, or to the start page when there is none.
          onLeft={async () => navigate('/app', { replace: true })}
        />
      )}
    </>
  );
}
