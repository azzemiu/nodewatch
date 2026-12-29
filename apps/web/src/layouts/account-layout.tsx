import { Outlet } from 'react-router';
import { SettingsLayout } from '@/components/shared/settings-layout';
import {
  ACCOUNT_PATH,
  APPEARANCE_PATH,
  DELETED_WORKSPACES_PATH,
  RECEIVED_INVITATIONS_PATH,
  SECURITY_PATH,
} from '@/lib/account-paths';
import { WORKSPACES_PATH } from '@/lib/workspaces/describe-workspace';

const LINKS = [
  { label: 'Profile', path: ACCOUNT_PATH },
  { label: 'Security', path: SECURITY_PATH },
  { label: 'Appearance', path: APPEARANCE_PATH },
  { label: 'Invitations', path: RECEIVED_INVITATIONS_PATH },
  { label: 'Deleted workspaces', path: DELETED_WORKSPACES_PATH },
  { label: 'Your workspaces', path: WORKSPACES_PATH, isElsewhere: true },
];

/** Everything about the person. Works with and without a workspace. */
export function AccountLayout() {
  return (
    <SettingsLayout
      title="Your account"
      description="The same in all of your workspaces."
      label="Your account"
      links={LINKS}
    >
      <Outlet />
    </SettingsLayout>
  );
}
