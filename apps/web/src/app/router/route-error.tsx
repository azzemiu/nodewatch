import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ErrorScreen } from '@/components/shared/error-screen';
import { NotFoundPage } from '@/pages/not-found-page';

/** Set `hasLogo` where the error replaces the layout. */
export function RouteError({ hasLogo = false }: { hasLogo?: boolean }) {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  return <ErrorScreen hasLogo={hasLogo} />;
}
