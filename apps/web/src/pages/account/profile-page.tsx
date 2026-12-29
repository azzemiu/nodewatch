import { AccountCard } from '@/features/auth/account-card';
import { usePageTitle } from '@/lib/use-page-title';

export function ProfilePage() {
  usePageTitle('Your account');
  return <AccountCard />;
}
