import { AppPage, Panel } from '@/components/shared/app-page';
import { AccountCard } from '@/features/auth/account-card';
import { Appearance } from '@/features/theme/appearance';
import { usePageTitle } from '@/lib/use-page-title';

export function AccountPage() {
  usePageTitle('Your account');
  return (
    <AppPage title="Your account" description="The same in all of your workspaces.">
      <AccountCard />
      <section aria-labelledby="appearance">
        <h2 id="appearance" className="type-h3">
          Appearance
        </h2>
        <p className="type-small mt-0.5 mb-3 text-muted-foreground">
          Kept in this browser, and not in your account.
        </p>
        <Panel className="p-5 sm:p-6">
          <Appearance />
        </Panel>
      </section>
    </AppPage>
  );
}
