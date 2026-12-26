import { Link } from 'react-router';
import { MessageScreen } from '@/components/shared/message-screen';
import { buttonStyles } from '@/components/ui/button-styles';
import { config } from '@/lib/config';
import { usePageTitle } from '@/lib/use-page-title';

/** Temporary, until there is a sign-in page or a public start page. */
export function HomePage() {
  usePageTitle();
  return (
    <MessageScreen
      title={config.appName}
      actions={
        <Link to="/status" className={buttonStyles()}>
          View system status
        </Link>
      }
    >
      <p>Infrastructure monitoring, incident response and team tasks in one workspace.</p>
      <p className="mt-3">The web application is under development and has no features yet.</p>
    </MessageScreen>
  );
}
