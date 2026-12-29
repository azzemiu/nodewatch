import { Panel } from '@/components/shared/app-page';
import { SettingsSection } from '@/components/shared/settings-layout';
import { Appearance, SidebarAppearance } from '@/features/theme/appearance';
import { usePageTitle } from '@/lib/use-page-title';

export function AppearancePage() {
  usePageTitle('Appearance');
  return (
    <SettingsSection
      title="Appearance"
      text="Kept in this browser, for all of its tabs, and not in your account."
    >
      <Panel className="flex flex-col gap-5 p-5 sm:p-6">
        <Appearance />
        <SidebarAppearance />
      </Panel>
    </SettingsSection>
  );
}
