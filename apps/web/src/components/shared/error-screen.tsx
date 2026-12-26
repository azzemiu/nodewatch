import { Button } from '@/components/ui/button';
import { MessageScreen } from './message-screen';

/** Shown after an unexpected error. The details are in the browser console only. */
export function ErrorScreen() {
  return (
    <div role="alert">
      <MessageScreen
        title="Something went wrong"
        actions={
          <>
            <Button onClick={() => window.location.reload()}>Reload page</Button>
            <Button asChild variant="outline">
              {/* Not a router link, because the router itself may have failed. */}
              <a href="/">Go to start page</a>
            </Button>
          </>
        }
      >
        <p>This page could not be displayed. Reloading it usually helps.</p>
      </MessageScreen>
    </div>
  );
}
