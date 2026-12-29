import type {
  AnswerInvitationRequest,
  CreateInvitationRequest,
  InvitationDelivery,
  InvitationListResponse,
  InvitationPreviewRequest,
  InvitationPreviewResponse,
  InvitationResponse,
  InvitationStatus,
  ReceivedInvitationResponse,
} from '@nodewatch/shared';
import { z } from 'zod';
import type { ApiPath, HttpMethods, RequestOptions } from '@/lib/api/http-methods';
import { ROLES, workspaceSchema } from '@/lib/workspaces/workspace-api';

const STATUSES = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'REVOKED',
  'EXPIRED',
] as const satisfies InvitationStatus[];
const DELIVERIES = [
  'PENDING',
  'SENDING',
  'SENT',
  'FAILED',
  'UNKNOWN',
] as const satisfies InvitationDelivery[];

const timestamp = z.iso.datetime();
const inviterSchema = z.object({ firstName: z.string(), lastName: z.string() });

const invitationSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: z.enum(ROLES),
  status: z.enum(STATUSES),
  delivery: z.enum(DELIVERIES),
  invitedBy: inviterSchema.extend({ userId: z.string() }),
  createdAt: timestamp,
  lastSentAt: timestamp,
  resendAvailableAt: timestamp,
  expiresAt: timestamp,
}) satisfies z.ZodType<InvitationResponse>;

const listSchema = z.object({
  items: z.array(invitationSchema),
  nextCursor: z.string().nullable(),
}) satisfies z.ZodType<InvitationListResponse>;

const offerSchema = z.object({
  id: z.uuid(),
  workspaceName: z.string(),
  role: z.enum(ROLES),
  invitedBy: inviterSchema,
  expiresAt: timestamp,
});

const receivedSchema = offerSchema.extend({
  confirmationRequired: z.boolean(),
}) satisfies z.ZodType<ReceivedInvitationResponse>;

const previewSchema = offerSchema.extend({
  email: z.string(),
}) satisfies z.ZodType<InvitationPreviewResponse>;

const invitations = (workspaceId: string): ApiPath =>
  `/workspaces/${encodeURIComponent(workspaceId)}/invitations`;

/** For the people who manage a workspace. */
export const invitationApi = {
  list: (
    http: HttpMethods,
    workspaceId: string,
    query: { status?: InvitationStatus | undefined; cursor?: string | undefined },
    options?: RequestOptions,
  ) => http.get(invitations(workspaceId), { ...options, query, schema: listSchema }),
  create: (http: HttpMethods, workspaceId: string, body: CreateInvitationRequest) =>
    http.post(invitations(workspaceId), { body, schema: invitationSchema }),
  resend: (http: HttpMethods, workspaceId: string, id: string) =>
    http.post(`${invitations(workspaceId)}/${encodeURIComponent(id)}/resend`, {
      schema: invitationSchema,
    }),
  revoke: (http: HttpMethods, workspaceId: string, id: string) =>
    http.delete(`${invitations(workspaceId)}/${encodeURIComponent(id)}`),
};

/** For the invited person. The token is only ever part of a body. */
export const receivedApi = {
  preview: (http: HttpMethods, body: InvitationPreviewRequest) =>
    http.post('/invitations/preview', { body, schema: previewSchema }),
  list: (http: HttpMethods, options?: RequestOptions) =>
    http.get('/invitations', { ...options, schema: z.array(receivedSchema) }),
  accept: (http: HttpMethods, id: string, body: AnswerInvitationRequest) =>
    http.post(`/invitations/${encodeURIComponent(id)}/accept`, { body, schema: workspaceSchema }),
  decline: (http: HttpMethods, id: string, body: AnswerInvitationRequest) =>
    http.post(`/invitations/${encodeURIComponent(id)}/decline`, { body }),
};
