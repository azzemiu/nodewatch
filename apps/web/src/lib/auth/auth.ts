import { api } from '@/lib/api/api';
import { AuthSession } from './auth-session';

/** The session of this browser. React components use it through hooks. */
export const authSession = new AuthSession(api);

/** For endpoints that need a signed-in user. Same methods as `api`. */
export const protectedApi = authSession.api;
