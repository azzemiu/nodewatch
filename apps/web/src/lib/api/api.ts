import { config } from '@/lib/config';
import { ApiClient } from './api-client';

/** For public endpoints. `protectedApi` in `@/lib/auth/auth` sends the access token. */
export const api = new ApiClient(config.apiUrl);
