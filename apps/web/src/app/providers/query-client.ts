import { QueryClient } from '@tanstack/react-query';
import { isTemporary } from '@/lib/api/api-error';

const MAX_RETRIES = 2;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Components that appear shortly after each other share one request.
        staleTime: 30_000,
        // Repeating a request does not fix a client error, such as a missing permission.
        retry: (failures, error) => failures < MAX_RETRIES && isTemporary(error),
      },
      // The first attempt may have succeeded although its response was lost.
      mutations: { retry: false },
    },
  });
}
