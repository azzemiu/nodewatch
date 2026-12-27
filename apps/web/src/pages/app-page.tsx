import { AccountCard } from '@/features/auth/account-card';
import { useCurrentUser } from '@/lib/auth/use-auth';
import { usePageTitle } from '@/lib/use-page-title';

/** The first page after signing in, until the dashboard replaces it. */
export function AppPage() {
  usePageTitle('Your account');
  const { data: user } = useCurrentUser();
  return (
    <div className="mx-auto w-full max-w-2xl animate-in px-4 py-10 duration-scene ease-out fade-in slide-in-from-bottom-2 sm:px-6 sm:py-16">
      <h1 className="type-display wrap-anywhere">
        {user ? `Welcome, ${user.firstName}` : 'Welcome'}
      </h1>
      <p className="mt-3 mb-8 max-w-prose text-muted-foreground">
        You are signed in. The workspace dashboard is still under development and will appear here.
      </p>
      <AccountCard />
    </div>
  );
}
