import { SystemStatus } from '@/features/system-status/system-status';
import { usePageTitle } from '@/lib/use-page-title';

export function StatusPage() {
  usePageTitle('System Status');
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-2xl">System Status</h1>
      <p className="mt-2 mb-8 text-muted-foreground">
        Live connection between this browser, the API and its database.
      </p>
      <SystemStatus />
    </div>
  );
}
