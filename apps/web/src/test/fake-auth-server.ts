import type {
  DeletedWorkspaceResponse,
  SessionResponse,
  UserProfile,
  WorkspacePermission,
  WorkspaceResponse,
  WorkspaceRole,
} from '@nodewatch/shared';
import { FakeTeam, type FakeWorkspace, TIME } from './fake-team';
import { errorBody, json, mockFetch } from './mock-api';

export const PASSWORD = '  spaces and Ünicode stay  ';
export const LIFETIME_SECONDS = 900;

type Answer = () => Response | Promise<Response>;

/** All fields that requests of the application can have. */
interface Body {
  name?: string;
  email?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  token?: string;
  newPassword?: string;
  role?: string;
  userId?: string;
  workspaceName?: string;
  currentPassword?: string;
}

interface FakeSession {
  id: string;
  userId: string;
  isActive: boolean;
}

/** Shorter than the real ones. The application must show what it gets, and not what it expects. */
const PERMISSIONS: Record<WorkspaceRole, WorkspacePermission[]> = {
  OWNER: [
    'workspace:view',
    'workspace:manage',
    'members:view-emails',
    'members:manage',
    'admins:manage',
    'ownership:transfer',
    'workspace:delete',
  ],
  ADMIN: ['workspace:view', 'workspace:manage', 'members:view-emails', 'members:manage'],
  MEMBER: ['workspace:view', 'tasks:write'],
  VIEWER: ['workspace:view'],
};

/** An ID that says which workspace of a test it belongs to. */
export const workspaceId = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

export function apiError(statusCode: number, code: string, headers?: Record<string, string>) {
  return json(errorBody({ statusCode, code }), statusCode, headers);
}

function describeWorkspace({ id, name, roles, deletedAt }: FakeWorkspace, userId: string) {
  const role = deletedAt ? undefined : roles.get(userId);
  const dates = { createdAt: TIME, updatedAt: TIME };
  const known = role && { id, name, role, permissions: PERMISSIONS[role], ...dates };
  return known ? [known satisfies WorkspaceResponse] : [];
}

/** Lets other requests run in between. Works with fake timers. */
async function latency(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/**
 * Imitates the sessions of the API for mocked tests: refresh tokens work once, and using one
 * again ends the session. All tabs of a test share its cookie, like in one browser.
 */
export class FakeAuthServer {
  readonly users = new Map(
    ['alex', 'robin'].map((name) => [
      `${name}@example.com`,
      {
        id: name,
        firstName: name,
        password: PASSWORD,
        lastName: 'Morgan',
        emailVerifiedAt: null as string | null,
      },
    ]),
  );
  /** The users of links in emails, which work once. The token `valid` always works. */
  readonly linkOwners = new Map<string, string>();
  readonly sessions: FakeSession[] = [];
  readonly workspaces: FakeWorkspace[] = [];
  readonly team = new FakeTeam(
    this.workspaces,
    (id) => this.person(id),
    (actor, role) =>
      role !== 'OWNER' &&
      PERMISSIONS[actor].includes(role === 'ADMIN' ? 'admins:manage' : 'members:manage'),
    (workspace, userId) => describeWorkspace(workspace, userId)[0],
  );
  /** Members who exist only in the team are verified, except for these. */
  readonly unverifiedMembers = new Set<string>();
  cookie: string | undefined;
  reusedTokens = 0;
  readonly requests: { name: string; init: RequestInit }[] = [];
  private readonly refreshTokens = new Map<string, { session: FakeSession; isUsed: boolean }>();
  private readonly accessTokens = new Map<string, { session: FakeSession; expiresAt: number }>();
  private readonly planned = new Map<string, Answer[]>();
  private counter = 0;

  constructor() {
    mockFetch((url, init) => this.handle(url, init));
  }

  /** Answers the next requests with this name, such as `POST /auth/refresh`, differently. */
  plan(name: string, ...answers: Answer[]): void {
    this.planned.set(name, [...(this.planned.get(name) ?? []), ...answers]);
  }

  count(name: string): number {
    return this.requests.filter((request) => request.name === name).length;
  }

  last(name: string) {
    const init = this.requests.findLast((request) => request.name === name)?.init;
    if (!init) throw new Error(`No request ${name}`);
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    return { headers: init.headers as Record<string, string>, init, body };
  }

  /** Adds a workspace with one member. */
  addWorkspace(name: string, role: WorkspaceRole = 'OWNER', userId = 'alex'): FakeWorkspace {
    const id = workspaceId(this.workspaces.length + 1);
    const workspace = { id, name, roles: new Map([[userId, role]]) };
    this.workspaces.push(workspace);
    return workspace;
  }

  verifyAll(): void {
    for (const user of this.users.values()) user.emailVerifiedAt = TIME;
  }

  /** Signs in without a request of the application, as on an earlier visit. */
  rememberUser(userId = 'alex'): FakeSession {
    const session = { id: `session-${++this.counter}`, userId, isActive: true };
    this.sessions.push(session);
    this.setCookie(session);
    return session;
  }

  /** As if the access tokens had expired earlier than the application thinks. */
  forgetAccessTokens(): void {
    this.accessTokens.clear();
  }

  /** The next request is processed, but its answer gets lost together with the cookie. */
  processAndLose(name: string): void {
    this.plan(name, () => {
      const { cookie } = this;
      this.route(name, this.requests.at(-1)?.init ?? {});
      this.cookie = cookie;
      throw new TypeError('Failed to fetch');
    });
  }

  /** Answers the next request at once, but the answer arrives only with the returned function. */
  hold(name: string): () => void {
    let release = () => {};
    const arrival = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.plan(name, async () => {
      const response = this.route(name, this.requests.at(-1)?.init ?? {});
      await arrival;
      return response;
    });
    return release;
  }

  /** The browser reads the cookie when it sends a request, and stores it with the answer. */
  private async handle(url: string, init: RequestInit): Promise<Response> {
    const name = `${init.method} ${url.replace('http://localhost:3000/api/v1', '')}`;
    this.requests.push({ name, init });
    const answer = this.planned.get(name)?.shift();
    if (answer) return answer();
    const sent = this.cookie;
    await latency();
    const stored = this.cookie;
    this.cookie = sent;
    const response = this.route(name, init);
    const received = this.cookie;
    this.cookie = stored;
    await latency();
    if (received !== sent) this.cookie = received;
    return response;
  }

  private route(name: string, init: RequestInit): Response {
    const headers = init.headers as Record<string, string>;
    const body = (typeof init.body === 'string' ? JSON.parse(init.body) : {}) as Body;
    const access = this.accessTokens.get(headers['Authorization']?.replace('Bearer ', '') ?? '');

    switch (name) {
      case 'GET /health':
        return json({ status: 'ok', service: 'nodewatch-api', timestamp: TIME });
      case 'GET /health/ready':
        return json({ status: 'ready', database: 'connected', timestamp: TIME });
      case 'POST /auth/register': {
        // The same answer for a known address, whose account stays as it is.
        const { email = '', password = '', firstName = '' } = body;
        if (!this.users.has(email)) {
          this.users.set(email, {
            ...{ id: firstName, firstName, lastName: 'Morgan', password },
            emailVerifiedAt: null,
          });
        }
        return json({ message: 'Done' }, 202);
      }
      case 'POST /auth/resend-verification':
      case 'POST /auth/forgot-password':
        return json({ message: 'Done' }, 202);
      case 'POST /auth/verify-email': {
        const owner = this.linkOwners.get(body.token ?? '');
        if (!owner && body.token !== 'valid') return apiError(400, 'INVALID_TOKEN');
        this.linkOwners.delete(body.token ?? '');
        for (const user of this.users.values()) {
          if (!owner || user.id === owner) user.emailVerifiedAt = TIME;
        }
        return json({ message: 'Done' });
      }
      case 'POST /invitations/preview':
        return this.team.preview(body.token);
      case 'POST /auth/reset-password': {
        const owner = this.linkOwners.get(body.token ?? '');
        if (!owner && body.token !== 'valid') return apiError(400, 'INVALID_TOKEN');
        this.linkOwners.delete(body.token ?? '');
        for (const user of this.users.values()) {
          if (user.id === owner) user.password = body.newPassword ?? '';
        }
        for (const session of this.sessions) {
          if (!owner || session.userId === owner) session.isActive = false;
        }
        return json({ message: 'Done' });
      }
      case 'POST /auth/login': {
        const user = this.users.get(body.email ?? '');
        if (user?.password !== body.password) return apiError(401, 'INVALID_CREDENTIALS');
        const session = this.rememberUser(user?.id);
        return json({ ...this.issue(session), user: this.profile(session) });
      }
      case 'POST /auth/refresh':
      case 'POST /auth/logout':
        if (headers['X-CSRF-Protection'] !== '1' || init.credentials !== 'include') {
          return apiError(403, 'CSRF_REJECTED');
        }
        return name.endsWith('refresh') ? this.refresh() : this.logout(access?.session);
    }

    if (!access?.session.isActive || access.expiresAt <= Date.now()) {
      return apiError(401, 'UNAUTHORIZED');
    }
    return this.routeProtected(name, access.session, body);
  }

  private routeProtected(name: string, session: FakeSession, body: Body): Response {
    const [method = '', address = ''] = name.split(' ');
    const [path = '', query] = address.split('?');
    if (path.startsWith('/invitations') || path.startsWith('/workspaces/')) {
      if (path.startsWith('/invitations') && !this.profile(session).emailVerifiedAt) {
        return apiError(403, 'EMAIL_NOT_VERIFIED');
      }
      const { userId } = session;
      const request = { method, path, query: new URLSearchParams(query), body, userId };
      const answer =
        this.routeSerious(`${method} ${path}`, session, body) ?? this.team.route(request);
      if (answer) return answer;
    }
    if (path.startsWith('/deleted-workspaces')) return this.routeDeleted(name, session, body);
    if (path.startsWith('/workspaces')) return this.routeWorkspaces(name, session, body);
    if (name === 'POST /auth/confirm-email') return json({ message: 'Done' }, 202);
    if (name === 'GET /auth/me') return json(this.profile(session));
    if (name === 'PATCH /auth/me') {
      const user = [...this.users.values()].find(({ id }) => id === session.userId)!;
      user.firstName = body.firstName ?? '';
      user.lastName = body.lastName ?? '';
      return json(this.profile(session));
    }
    if (name === 'POST /auth/logout-others') {
      const others = this.sessions.filter(
        (other) => other.isActive && other.userId === session.userId && other !== session,
      );
      for (const other of others) other.isActive = false;
      return json({ revokedSessions: others.length });
    }
    if (name === 'GET /auth/sessions') return json(this.list(session));
    if (name === 'POST /auth/logout-all' || name === 'POST /auth/change-password') {
      if (name.endsWith('password')) {
        if (!this.isPassword(session, body)) return apiError(400, 'INVALID_CURRENT_PASSWORD');
        if (body.newPassword === body.currentPassword) return apiError(400, 'PASSWORD_UNCHANGED');
        for (const user of this.users.values()) {
          if (user.id === session.userId) user.password = body.newPassword ?? '';
        }
      }
      for (const other of this.sessions) {
        if (other.userId === session.userId) other.isActive = false;
      }
      this.cookie = undefined;
      return name.endsWith('all') ? new Response(null, { status: 204 }) : json({ message: 'Done' });
    }
    if (name.startsWith('DELETE /auth/sessions/')) {
      const target = this.sessions.find(({ id, isActive }) => isActive && name.endsWith(`/${id}`));
      if (!target) return apiError(404, 'SESSION_NOT_FOUND');
      target.isActive = false;
      if (target === session) this.cookie = undefined;
      return new Response(null, { status: 204 });
    }
    return json({ owner: session.userId });
  }

  private routeWorkspaces(name: string, session: FakeSession, body: { name?: string }): Response {
    const { userId } = session;
    const describe = (workspace: FakeWorkspace) => describeWorkspace(workspace, userId);
    if (name === 'GET /workspaces') {
      const sorted = this.workspaces.toSorted((a, b) => a.name.localeCompare(b.name));
      return json(sorted.flatMap(describe));
    }
    if (name === 'POST /workspaces') {
      if (!this.profile(session).emailVerifiedAt) return apiError(403, 'EMAIL_NOT_VERIFIED');
      const created = this.addWorkspace(body.name ?? '', 'OWNER', userId);
      return json(describe(created)[0], 201);
    }
    const workspace = this.workspaces.find(({ id }) => name === `GET /workspaces/${id}`);
    const [answer] = workspace ? describe(workspace) : [];
    return answer ? json(answer) : apiError(404, 'WORKSPACE_NOT_FOUND');
  }

  private isPassword({ userId }: FakeSession, { currentPassword }: Body): boolean {
    return [...this.users.values()].some(
      ({ id, password }) => id === userId && password === currentPassword,
    );
  }

  /** Renaming, transferring and deleting, with the checks in the order of the API. */
  private routeSerious(name: string, session: FakeSession, body: Body): Response | undefined {
    const [, method, id, action] = /^(\w+) \/workspaces\/([^/]+)(?:\/([^/]+))?$/.exec(name) ?? [];
    const isRename = method === 'PATCH' && !action;
    const isTransfer = method === 'POST' && action === 'transfer';
    if (!isRename && !isTransfer && !(method === 'POST' && action === 'delete')) return undefined;
    if (!isRename && !this.isPassword(session, body)) {
      return apiError(400, 'INVALID_CURRENT_PASSWORD');
    }
    const workspace = this.workspaces.find((one) => one.id === id);
    const [known] = workspace ? describeWorkspace(workspace, session.userId) : [];
    if (!workspace || !known) return apiError(404, 'WORKSPACE_NOT_FOUND');
    const needed = isRename
      ? 'workspace:manage'
      : isTransfer
        ? 'ownership:transfer'
        : 'workspace:delete';
    if (!known.permissions.includes(needed)) return apiError(403, 'PERMISSION_DENIED');
    if (isRename) {
      workspace.name = body.name ?? '';
      return json(describeWorkspace(workspace, session.userId)[0]);
    }
    if (body.workspaceName !== workspace.name) return apiError(400, 'CONFIRMATION_MISMATCH');
    if (isTransfer) {
      const target = body.userId ?? '';
      if (target === session.userId) return apiError(409, 'OWN_MEMBERSHIP');
      if (!workspace.roles.has(target)) return apiError(404, 'MEMBER_NOT_FOUND');
      if (this.unverifiedMembers.has(target)) return apiError(409, 'MEMBER_NOT_VERIFIED');
      workspace.roles.set(session.userId, 'ADMIN').set(target, 'OWNER');
      return json(describeWorkspace(workspace, session.userId)[0]);
    }
    workspace.deletedAt = new Date().toISOString();
    workspace.restorableUntil = new Date(Date.now() + 30 * 24 * 3_600_000).toISOString();
    for (const invitation of this.team.invitations) {
      if (invitation.workspaceId === id && invitation.status === 'PENDING') {
        invitation.status = 'REVOKED';
      }
    }
    return json(this.describeDeleted(workspace));
  }

  private describeDeleted({ id, name, deletedAt = '', restorableUntil = '' }: FakeWorkspace) {
    return { id, name, deletedAt, restorableUntil } satisfies DeletedWorkspaceResponse;
  }

  private routeDeleted(name: string, session: FakeSession, body: Body): Response {
    const own = this.workspaces.filter(
      ({ deletedAt, roles }) => deletedAt && roles.get(session.userId) === 'OWNER',
    );
    const isOver = ({ restorableUntil = '' }: FakeWorkspace) =>
      Date.parse(restorableUntil) <= Date.now();
    if (name === 'GET /deleted-workspaces') {
      return json(own.filter((one) => !isOver(one)).map((one) => this.describeDeleted(one)));
    }
    if (!this.isPassword(session, body)) return apiError(400, 'INVALID_CURRENT_PASSWORD');
    const workspace = own.find(({ id }) => name === `POST /deleted-workspaces/${id}/restore`);
    if (!workspace) return apiError(404, 'WORKSPACE_NOT_FOUND');
    if (isOver(workspace)) return apiError(409, 'RECOVERY_PERIOD_OVER');
    workspace.deletedAt = undefined;
    return json(describeWorkspace(workspace, session.userId)[0]);
  }

  private refresh(): Response {
    const token = this.refreshTokens.get(this.cookie ?? '');
    if (token?.isUsed) {
      this.reusedTokens++;
      token.session.isActive = false;
    }
    if (!token?.session.isActive) {
      this.cookie = undefined;
      return apiError(401, 'INVALID_REFRESH_TOKEN');
    }
    token.isUsed = true;
    this.setCookie(token.session);
    return json(this.issue(token.session));
  }

  private logout(session: FakeSession | undefined): Response {
    const token = this.refreshTokens.get(this.cookie ?? '');
    if (token) token.session.isActive = false;
    if (session) session.isActive = false;
    this.cookie = undefined;
    return new Response(null, { status: 204 });
  }

  private setCookie(session: FakeSession): void {
    this.cookie = `refresh-${++this.counter}`;
    this.refreshTokens.set(this.cookie, { session, isUsed: false });
  }

  private issue(session: FakeSession) {
    const claims = btoa(JSON.stringify({ sub: session.userId, sid: session.id }));
    const accessToken = `header.${claims}.${++this.counter}`;
    const expiresAt = Date.now() + LIFETIME_SECONDS * 1000;
    this.accessTokens.set(accessToken, { session, expiresAt });
    return { accessToken, tokenType: 'Bearer', expiresIn: LIFETIME_SECONDS };
  }

  private person(userId: string) {
    const [email, user] = [...this.users].find(([, { id }]) => id === userId) ?? [];
    return email && user
      ? { id: userId, firstName: user.firstName, lastName: user.lastName, email }
      : undefined;
  }

  private profile({ userId }: FakeSession): UserProfile {
    const [email, user] = [...this.users].find(([, { id }]) => id === userId) ?? [];
    if (!email || !user) throw new Error('Unknown user');
    const { id, firstName, lastName, emailVerifiedAt } = user;
    const dates = { createdAt: TIME, updatedAt: TIME };
    return { id, email, firstName, lastName, emailVerifiedAt, ...dates };
  }

  private list(current: FakeSession): SessionResponse[] {
    const dates = { createdAt: TIME, lastActivityAt: TIME, expiresAt: TIME };
    return this.sessions
      .filter(({ userId, isActive }) => isActive && userId === current.userId)
      .map(({ id }) => ({ id, isCurrent: id === current.id, userAgent: null, ...dates }));
  }
}
