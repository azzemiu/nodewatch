import { PageHeader } from '@/components/shared/headers';
import { SystemStatus } from '@/features/system-status/system-status';
import { usePageTitle } from '@/lib/use-page-title';

export function StatusPage() {
  usePageTitle('System Status');
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader
        title="System Status"
        description="Live connection between this browser, the API and its database."
        className="mb-8"
      />
      <SystemStatus />
    </div>
  );
}
