import type {
  CreateWorkspaceRequest,
  WorkspacePermission,
  WorkspaceResponse,
  WorkspaceRole,
} from '@nodewatch/shared';
import { z } from 'zod';
import type { HttpMethods, RequestOptions } from '@/lib/api/http-methods';

export const ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const satisfies WorkspaceRole[];

/** What a role allows is decided by the API alone. The web application only knows the names. */
const PERMISSIONS = [
  'workspace:view',
  'workspace:manage',
  'workspace:delete',
  'ownership:transfer',
  'members:view-emails',
  'members:manage',
  'admins:manage',
  'assets:manage',
  'monitors:manage',
  'incidents:respond',
  'tasks:write',
  'comments:write',
  'comments:moderate',
  'work:receive',
] as const satisfies WorkspacePermission[];
const isPermission = (value: string): value is WorkspacePermission =>
  PERMISSIONS.some((permission) => permission === value);

export const workspaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  role: z.enum(ROLES),
  // A newer API can have more permissions. An open page must not fail because of them.
  permissions: z.array(z.string()).transform((all) => all.filter(isPermission)),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}) satisfies z.ZodType<WorkspaceResponse>;

export const workspaceApi = {
  list: (http: HttpMethods, options?: RequestOptions) =>
    http.get('/workspaces', { ...options, schema: z.array(workspaceSchema) }),
  get: (http: HttpMethods, id: string, options?: RequestOptions) =>
    http.get(`/workspaces/${encodeURIComponent(id)}`, { ...options, schema: workspaceSchema }),
  create: (http: HttpMethods, body: CreateWorkspaceRequest) =>
    http.post('/workspaces', { body, schema: workspaceSchema }),
};
