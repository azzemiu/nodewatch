import type {
  AccessTokenResponse,
  ChangePasswordRequest,
  EmailRequest,
  LoginRequest,
  LoginResponse,
  LogoutOthersResponse,
  MessageResponse,
  RegisterRequest,
  ResetPasswordRequest,
  SessionResponse,
  UpdateProfileRequest,
  UserProfile,
  UserSummary,
  VerifyEmailRequest,
} from '@nodewatch/shared';
import { z } from 'zod';
import {
  type ApiPath,
  type ApiRequest,
  type HttpMethod,
  HttpMethods,
  type RequestOptions,
} from '@/lib/api/http-methods';

const timestamp = z.iso.datetime();

const messageSchema = z.object({ message: z.string() }) satisfies z.ZodType<MessageResponse>;

const userSummarySchema = z.object({
  id: z.string(),
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
}) satisfies z.ZodType<UserSummary>;

const userProfileSchema = userSummarySchema.extend({
  emailVerifiedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
}) satisfies z.ZodType<UserProfile>;

const accessTokenSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().positive(),
}) satisfies z.ZodType<AccessTokenResponse>;

const loginSchema = accessTokenSchema.extend({
  user: userSummarySchema,
}) satisfies z.ZodType<LoginResponse>;

const sessionsSchema = z.array(
  z.object({
    id: z.string(),
    isCurrent: z.boolean(),
    userAgent: z.string().nullable(),
    createdAt: timestamp,
    lastActivityAt: timestamp,
    expiresAt: timestamp,
  }),
) satisfies z.ZodType<SessionResponse[]>;

const logoutOthersSchema = z.object({
  revokedSessions: z.number().int().nonnegative(),
}) satisfies z.ZodType<LogoutOthersResponse>;

/** Without this, the browser ignores the refresh cookie in requests and responses. */
const COOKIE = { credentials: 'include' } as const;
/** Proves that the request does not come from another site. */
const CSRF = { 'X-CSRF-Protection': '1' };

/** Adds an access token to the requests of another client. */
export class AuthorizedClient extends HttpMethods {
  constructor(
    private readonly client: HttpMethods,
    private readonly accessToken: string,
  ) {
    super();
  }

  override request(method: HttpMethod, path: ApiPath, options: ApiRequest = {}): Promise<unknown> {
    const headers = { ...options.headers, Authorization: `Bearer ${this.accessToken}` };
    return this.client.request(method, path, { ...options, headers });
  }
}

/**
 * The endpoints below `/auth`. The ones that change the refresh cookie are called by
 * `AuthSession` only, because they must not overlap with a refresh.
 */
export const authApi = {
  // Public
  register: (http: HttpMethods, body: RegisterRequest) =>
    http.post('/auth/register', { ...COOKIE, body, schema: messageSchema }),
  verifyEmail: (http: HttpMethods, body: VerifyEmailRequest) =>
    http.post('/auth/verify-email', { ...COOKIE, body, schema: messageSchema }),
  resendVerification: (http: HttpMethods, body: EmailRequest) =>
    http.post('/auth/resend-verification', { ...COOKIE, body, schema: messageSchema }),
  forgotPassword: (http: HttpMethods, body: EmailRequest) =>
    http.post('/auth/forgot-password', { ...COOKIE, body, schema: messageSchema }),
  resetPassword: (http: HttpMethods, body: ResetPasswordRequest) =>
    http.post('/auth/reset-password', { ...COOKIE, body, schema: messageSchema }),

  // Need an access token
  getCurrentUser: (http: HttpMethods, options?: RequestOptions) =>
    http.get('/auth/me', { ...options, ...COOKIE, schema: userProfileSchema }),
  updateCurrentUser: (http: HttpMethods, body: UpdateProfileRequest) =>
    http.patch('/auth/me', { ...COOKIE, body, schema: userProfileSchema }),
  /** Sends a link to the verified address of the user, for proving it again. */
  confirmEmail: (http: HttpMethods) =>
    http.post('/auth/confirm-email', { ...COOKIE, schema: messageSchema }),
  listSessions: (http: HttpMethods, options?: RequestOptions) =>
    http.get('/auth/sessions', { ...options, ...COOKIE, schema: sessionsSchema }),
  /** Neither this session nor its cookie changes. */
  logoutOthers: (http: HttpMethods) =>
    http.post('/auth/logout-others', { ...COOKIE, schema: logoutOthersSchema }),

  // Change the refresh cookie
  login: (http: HttpMethods, body: LoginRequest) =>
    http.post('/auth/login', { ...COOKIE, body, schema: loginSchema }),
  /**
   * When the page closes during this request, the browser still stores the new cookie.
   * Otherwise the next page would send the consumed token, which ends the session.
   */
  refresh: (http: HttpMethods) =>
    http.post('/auth/refresh', {
      ...COOKIE,
      headers: CSRF,
      keepalive: true,
      schema: accessTokenSchema,
    }),
  logout: (http: HttpMethods) => http.post('/auth/logout', { ...COOKIE, headers: CSRF }),
  logoutAll: (http: HttpMethods) => http.post('/auth/logout-all', COOKIE),
  changePassword: (http: HttpMethods, body: ChangePasswordRequest) =>
    http.post('/auth/change-password', { ...COOKIE, body, schema: messageSchema }),
  /** Changes the cookie only if it is the current session. */
  revokeSession: (http: HttpMethods, id: string) =>
    http.delete(`/auth/sessions/${encodeURIComponent(id)}`, COOKIE),
};
