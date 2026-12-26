import { Link } from 'react-router';
import { MessageScreen } from '@/components/shared/message-screen';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/lib/use-page-title';

/** Temporary, until there is a sign-in page or a public start page. */
export function HomePage() {
  usePageTitle();
  return (
    <MessageScreen
      title="Infrastructure monitoring, incident response and team tasks"
      actions={
        <Button asChild>
          <Link to="/status">View system status</Link>
        </Button>
      }
    >
      <p>The web application is under development and has no features yet.</p>
    </MessageScreen>
  );
}
