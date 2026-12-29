import type {
  ChangeMemberRoleRequest,
  MemberListResponse,
  MemberResponse,
  MemberRoleChangeResponse,
  UnassignedWork,
  WorkspaceRole,
} from '@nodewatch/shared';
import { z } from 'zod';
import type { ApiPath, HttpMethods, RequestOptions } from '@/lib/api/http-methods';
import { ROLES } from '@/lib/workspaces/workspace-api';

const memberSchema = z.object({
  userId: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string().nullable(),
  role: z.enum(ROLES),
  joinedAt: z.iso.datetime(),
}) satisfies z.ZodType<MemberResponse>;

const listSchema = z.object({
  items: z.array(memberSchema),
  nextCursor: z.string().nullable(),
}) satisfies z.ZodType<MemberListResponse>;

const unassignedSchema = z.object({
  unassignedTasks: z.number(),
  assetsWithoutOwner: z.number(),
}) satisfies z.ZodType<UnassignedWork>;

const roleChangeSchema = memberSchema.extend(
  unassignedSchema.shape,
) satisfies z.ZodType<MemberRoleChangeResponse>;

export interface MemberFilter {
  search?: string | undefined;
  role?: WorkspaceRole | undefined;
}

const members = (workspaceId: string): ApiPath =>
  `/workspaces/${encodeURIComponent(workspaceId)}/members`;
const member = (workspaceId: string, userId: string): ApiPath =>
  `${members(workspaceId)}/${encodeURIComponent(userId)}`;

export const memberApi = {
  list: (
    http: HttpMethods,
    workspaceId: string,
    {
      search,
      role,
      cursor,
      limit,
    }: MemberFilter & { cursor?: string | undefined; limit?: number | undefined },
    options?: RequestOptions,
  ) =>
    http.get(members(workspaceId), {
      ...options,
      query: { search, role, cursor, limit },
      schema: listSchema,
    }),
  get: (http: HttpMethods, workspaceId: string, userId: string, options?: RequestOptions) =>
    http.get(member(workspaceId, userId), { ...options, schema: memberSchema }),
  changeRole: (
    http: HttpMethods,
    workspaceId: string,
    userId: string,
    body: ChangeMemberRoleRequest,
  ) => http.patch(member(workspaceId, userId), { body, schema: roleChangeSchema }),
  remove: (http: HttpMethods, workspaceId: string, userId: string) =>
    http.delete(member(workspaceId, userId), { schema: unassignedSchema }),
  leave: (http: HttpMethods, workspaceId: string) =>
    http.post(`/workspaces/${encodeURIComponent(workspaceId)}/leave`),
};
