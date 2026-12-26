import { Link } from 'react-router';
import { MessageScreen } from '@/components/shared/message-screen';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/lib/use-page-title';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <MessageScreen
      title="Page not found"
      actions={
        <Button asChild>
          <Link to="/">Go to start page</Link>
        </Button>
      }
    >
      <p>This address does not exist. It may contain a typing error, or the page has moved.</p>
    </MessageScreen>
  );
}
