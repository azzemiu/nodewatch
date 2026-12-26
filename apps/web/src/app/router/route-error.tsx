import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ErrorScreen } from '@/components/shared/error-screen';
import { NotFoundPage } from '@/pages/not-found-page';

export function RouteError() {
  const error = useRouteError();
  return isRouteErrorResponse(error) && error.status === 404 ? <NotFoundPage /> : <ErrorScreen />;
}
