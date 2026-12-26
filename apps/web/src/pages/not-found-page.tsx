import { Link } from 'react-router';
import { MessageScreen } from '@/components/shared/message-screen';
import { buttonStyles } from '@/components/ui/button-styles';
import { usePageTitle } from '@/lib/use-page-title';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <MessageScreen
      title="Page not found"
      actions={
        <Link to="/" className={buttonStyles()}>
          Go to start page
        </Link>
      }
    >
      <p>This address does not exist. It may contain a typing error, or the page has moved.</p>
    </MessageScreen>
  );
}
