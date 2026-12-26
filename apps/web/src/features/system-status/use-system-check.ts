import { useQuery } from '@tanstack/react-query';
import { checkSystem, type SystemCheck } from './check-system';

const REFRESH_INTERVAL_MS = 30_000;
const QUERY_KEY = ['system-check'];

/** Checks the system now, every 30 seconds while the page is visible, and on its return. */
export function useSystemCheck() {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ client, signal }) =>
      checkSystem(signal, client.getQueryData<SystemCheck>(QUERY_KEY)?.lastSuccessAt),
    staleTime: 0,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    // Queries normally pause when the browser is offline. This one has to report it.
    networkMode: 'always',
    // Stays when the user signs out.
    meta: { isPublic: true },
    // Not a status but a mistake in the code, so the error page of the route shows it.
    throwOnError: true,
  });
  return {
    check: error ? undefined : data,
    isChecking: isFetching,
    // Joins a check that is already running.
    refresh: () => void refetch({ cancelRefetch: false }),
  };
}
