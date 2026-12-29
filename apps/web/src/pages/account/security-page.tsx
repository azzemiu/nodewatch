import { Panel } from '@/components/shared/app-page';
import { SettingsSection } from '@/components/shared/settings-layout';
import { ChangePasswordForm } from '@/features/auth/change-password-form';
import { SessionActions, SessionList } from '@/features/auth/session-list';
import { usePageTitle } from '@/lib/use-page-title';

export function SecurityPage() {
  usePageTitle('Security');
  return (
    <>
      <SettingsSection title="Password" text="A new password signs you out everywhere, also here.">
        <Panel className="p-5 sm:p-6">
          <ChangePasswordForm forgotPasswordPath="/forgot-password" />
        </Panel>
      </SettingsSection>
      <SettingsSection
        title="Sessions"
        text="Where you are signed in. The name comes from the browser and may be wrong. The last activity is only renewed from time to time."
      >
        <SessionList />
        <div className="mt-3">
          <SessionActions />
        </div>
      </SettingsSection>
    </>
  );
}
