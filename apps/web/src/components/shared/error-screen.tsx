import { buttonStyles } from '@/components/ui/button-styles';
import { MessageScreen } from './message-screen';

/** Shown after an unexpected error. The details are in the browser console only. */
export function ErrorScreen() {
  return (
    <div role="alert">
      <MessageScreen
        title="Something went wrong"
        actions={
          <>
            <button
              type="button"
              className={buttonStyles()}
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
            {/* Not a router link, because the router itself may have failed. */}
            <a href="/" className={buttonStyles('outline')}>
              Go to start page
            </a>
          </>
        }
      >
        <p>This page could not be displayed. Reloading it usually helps.</p>
      </MessageScreen>
    </div>
  );
}
