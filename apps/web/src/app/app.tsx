import { RouterProvider, type RouterProviderProps } from 'react-router/dom';
import type { AuthSession } from '@/lib/auth/auth-session';
import { AppProviders } from './providers/app-providers';

interface AppProps {
  router: RouterProviderProps['router'];
  /** Tests use their own session. */
  session?: AuthSession;
}

export function App({ router, session }: AppProps) {
  return (
    <AppProviders {...(session && { session })}>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
