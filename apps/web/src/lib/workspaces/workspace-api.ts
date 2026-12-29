import type {
  CreateWorkspaceRequest,
  DeletedWorkspaceResponse,
  DeleteWorkspaceRequest,
  RestoreWorkspaceRequest,
  TransferOwnershipRequest,
  UpdateWorkspaceRequest,
  WorkspacePermission,
  WorkspaceResponse,
  WorkspaceRole,
} from '@nodewatch/shared';
import { z } from 'zod';
import type { ApiPath, HttpMethods, RequestOptions } from '@/lib/api/http-methods';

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
  'assets:view-details',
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

const deletedSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  deletedAt: z.iso.datetime(),
  restorableUntil: z.iso.datetime(),
}) satisfies z.ZodType<DeletedWorkspaceResponse>;

const one = (id: string): ApiPath => `/workspaces/${encodeURIComponent(id)}`;

export const workspaceApi = {
  list: (http: HttpMethods, options?: RequestOptions) =>
    http.get('/workspaces', { ...options, schema: z.array(workspaceSchema) }),
  get: (http: HttpMethods, id: string, options?: RequestOptions) =>
    http.get(one(id), { ...options, schema: workspaceSchema }),
  create: (http: HttpMethods, body: CreateWorkspaceRequest) =>
    http.post('/workspaces', { body, schema: workspaceSchema }),
  rename: (http: HttpMethods, id: string, body: UpdateWorkspaceRequest) =>
    http.patch(one(id), { body, schema: workspaceSchema }),
  /** Answers with the workspace as the previous owner sees it. */
  transfer: (http: HttpMethods, id: string, body: TransferOwnershipRequest) =>
    http.post(`${one(id)}/transfer`, { body, schema: workspaceSchema }),
  delete: (http: HttpMethods, id: string, body: DeleteWorkspaceRequest) =>
    http.post(`${one(id)}/delete`, { body, schema: deletedSchema }),
  /** Only what the user owns and can still restore. */
  listDeleted: (http: HttpMethods, options?: RequestOptions) =>
    http.get('/deleted-workspaces', { ...options, schema: z.array(deletedSchema) }),
  restore: (http: HttpMethods, id: string, body: RestoreWorkspaceRequest) =>
    http.post(`/deleted-workspaces/${encodeURIComponent(id)}/restore`, {
      body,
      schema: workspaceSchema,
    }),
};
