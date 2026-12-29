import type {
  InvitationDelivery,
  InvitationResponse,
  InvitationStatus,
  MemberResponse,
  ReceivedInvitationResponse,
  WorkspaceRole,
} from '@nodewatch/shared';
import { errorBody, json } from './mock-api';

export const TIME = '2026-01-01T12:00:00.000Z';

export interface FakePerson {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface FakeInvitation {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  status: InvitationStatus;
  delivery: InvitationDelivery;
  token: string;
  confirmationRequired: boolean;
  resendAvailableAt: string;
}

export interface FakeWorkspace {
  id: string;
  name: string;
  /** By the ID of the user. */
  roles: Map<string, WorkspaceRole>;
  /** Hides it from everybody, except from its owner in the list of deleted workspaces. */
  deletedAt?: string | undefined;
  /** The API decides about the end, so tests can set it apart from the deletion. */
  restorableUntil?: string | undefined;
}

/** An ID that says which member or invitation of a test it belongs to. */
const idOf = (kind: 1 | 2, number: number) =>
  `${kind}0000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
export const personId = (number: number) => idOf(1, number);
export const invitationId = (number: number) => idOf(2, number);

const fail = (statusCode: number, code: string, headers?: Record<string, string>) =>
  json(errorBody({ statusCode, code }), statusCode, headers);
const NOTHING = () => new Response(null, { status: 204 });

interface Request {
  method: string;
  path: string;
  query: URLSearchParams;
  body: { email?: string; role?: string; token?: string };
  userId: string;
}

/** Imitates members and invitations. The rules are those of the API, as far as pages need them. */
export class FakeTeam {
  readonly people = new Map<string, FakePerson>();
  readonly invitations: FakeInvitation[] = [];
  pageSize = 50;
  /** What a removal or a new Viewer leaves behind. */
  unassigned = { unassignedTasks: 0, assetsWithoutOwner: 0 };
  /** What happens to the next emails, one after the other. The last one stays. */
  deliveries: InvitationDelivery[] = ['SENT'];
  /** The latest proof of the address of everybody is too old. */
  isConfirmationOld = false;

  constructor(
    private readonly workspaces: FakeWorkspace[],
    private readonly findPerson: (id: string) => FakePerson | undefined,
    private readonly mayManage: (actor: WorkspaceRole, role: WorkspaceRole) => boolean,
    private readonly describe: (workspace: FakeWorkspace, userId: string) => unknown,
  ) {}

  /** Adds somebody who exists only as a member. */
  addMember(workspace: FakeWorkspace, name: string, role: WorkspaceRole = 'MEMBER'): FakePerson {
    const [firstName = '', ...rest] = name.split(' ');
    const id = personId(this.people.size + 1);
    const email = `${name.toLowerCase().replaceAll(' ', '.')}@example.com`;
    const person = { id, firstName, lastName: rest.join(' '), email };
    this.people.set(id, person);
    workspace.roles.set(id, role);
    return person;
  }

  invite(
    workspace: FakeWorkspace,
    email: string,
    change: Partial<FakeInvitation> = {},
  ): FakeInvitation {
    const number = this.invitations.length + 1;
    const invitation: FakeInvitation = {
      id: invitationId(number),
      workspaceId: workspace.id,
      email,
      role: 'MEMBER',
      status: 'PENDING',
      delivery: 'SENT',
      token: `invitation-${number}`,
      confirmationRequired: false,
      resendAvailableAt: TIME,
      ...change,
    };
    this.invitations.push(invitation);
    return invitation;
  }

  /** Undefined for paths of other endpoints. */
  route(request: Request): Response | undefined {
    const [, first, second, third, fourth, fifth] = request.path.split('/');
    if (first === 'invitations') return this.routeReceived(request, second, third);
    const workspace = this.workspaces.find(({ id, deletedAt }) => id === second && !deletedAt);
    const actor = workspace?.roles.get(request.userId);
    if (!third) return undefined;
    if (!workspace || !actor) return fail(404, 'WORKSPACE_NOT_FOUND');
    if (third === 'leave') {
      if (actor === 'OWNER') return fail(409, 'OWNER_CANNOT_LEAVE');
      workspace.roles.delete(request.userId);
      return NOTHING();
    }
    if (third === 'members') return this.routeMembers(request, workspace, actor, fourth);
    if (!this.mayManage(actor, 'MEMBER')) return fail(403, 'PERMISSION_DENIED');
    return this.routeInvitations(request, workspace, actor, fourth, fifth);
  }

  private member(workspace: FakeWorkspace, id: string, reader: string): MemberResponse {
    const person = this.people.get(id) ?? this.findPerson(id);
    const role = workspace.roles.get(id);
    if (!person || !role) throw new Error(`Unknown member ${id}`);
    const seesEmails =
      id === reader || this.mayManage(workspace.roles.get(reader) ?? 'VIEWER', 'MEMBER');
    const { firstName, lastName, email } = person;
    return {
      userId: id,
      firstName,
      lastName,
      email: seesEmails ? email : null,
      role,
      joinedAt: TIME,
    };
  }

  private routeMembers(
    { method, query, body, userId }: Request,
    workspace: FakeWorkspace,
    actor: WorkspaceRole,
    memberId: string | undefined,
  ): Response {
    if (!memberId) {
      const search = query.get('search')?.toLowerCase() ?? '';
      const role = query.get('role');
      const found = [...workspace.roles.keys()]
        .map((id) => this.member(workspace, id, userId))
        .filter((one) => !role || one.role === role)
        .filter(({ firstName, lastName, email }) =>
          `${firstName} ${lastName} ${email ?? ''}`.toLowerCase().includes(search),
        )
        .toSorted((a, b) => a.firstName.localeCompare(b.firstName));
      return this.page(found, query);
    }
    const role = workspace.roles.get(memberId);
    if (!role) return fail(404, 'MEMBER_NOT_FOUND');
    if (method === 'GET') return json(this.member(workspace, memberId, userId));
    if (memberId === userId) return fail(409, 'OWN_MEMBERSHIP');
    const next = (body.role ?? role) as WorkspaceRole;
    if (!this.mayManage(actor, role) || !this.mayManage(actor, next)) {
      return fail(403, 'PERMISSION_DENIED');
    }
    if (method === 'DELETE') {
      workspace.roles.delete(memberId);
      return json(this.unassigned);
    }
    workspace.roles.set(memberId, next);
    return json({ ...this.member(workspace, memberId, userId), ...this.unassigned });
  }

  private page<T>(all: T[], query: URLSearchParams): Response {
    const start = Number(query.get('cursor') ?? 0);
    const end = start + this.pageSize;
    return json({ items: all.slice(start, end), nextCursor: end < all.length ? `${end}` : null });
  }

  private response(invitation: FakeInvitation): InvitationResponse {
    const { id, email, role, status, delivery, resendAvailableAt } = invitation;
    return {
      ...{ id, email, role, status, delivery, resendAvailableAt },
      invitedBy: { userId: 'alex', firstName: 'Alex', lastName: 'Morgan' },
      createdAt: TIME,
      lastSentAt: resendAvailableAt,
      expiresAt: '2030-01-08T12:00:00.000Z',
    };
  }

  private routeInvitations(
    { method, query, body }: Request,
    workspace: FakeWorkspace,
    actor: WorkspaceRole,
    id: string | undefined,
    action: string | undefined,
  ): Response {
    const own = this.invitations.filter(({ workspaceId }) => workspaceId === workspace.id);
    // Each look finds the email one step further.
    const progress = () => {
      for (const one of own) {
        if (one.delivery === 'PENDING' || one.delivery === 'SENDING') {
          one.delivery = this.deliveries[0] ?? 'SENT';
          if (this.deliveries.length > 1) this.deliveries.shift();
        }
      }
    };
    if (!id && method === 'GET') {
      const status = query.get('status');
      const found = own.filter((one) => !status || one.status === status).toReversed();
      const answer = this.page(
        found.map((one) => this.response(one)),
        query,
      );
      progress();
      return answer;
    }
    if (!id) {
      const { email = '', role = 'MEMBER' } = body;
      const address = email.toLowerCase();
      if (!this.mayManage(actor, role as WorkspaceRole)) return fail(403, 'PERMISSION_DENIED');
      const isMember = [...workspace.roles.keys()].some(
        (one) => (this.people.get(one) ?? this.findPerson(one))?.email === address,
      );
      if (isMember) return fail(409, 'ALREADY_MEMBER');
      if (own.some((one) => one.email === address && one.status === 'PENDING')) {
        return fail(409, 'INVITATION_PENDING');
      }
      const created = this.invite(workspace, address, {
        role: role as WorkspaceRole,
        delivery: 'PENDING',
        resendAvailableAt: new Date(Date.now() + 60_000).toISOString(),
      });
      return json(this.response(created), 201);
    }
    const invitation = own.find((one) => one.id === id);
    if (!invitation) return fail(404, 'INVITATION_NOT_FOUND');
    if (!this.mayManage(actor, invitation.role)) return fail(403, 'PERMISSION_DENIED');
    if (action === 'resend') {
      if (!['PENDING', 'EXPIRED'].includes(invitation.status)) {
        return fail(409, `INVITATION_${invitation.status}`);
      }
      Object.assign(invitation, {
        status: 'PENDING',
        delivery: 'PENDING',
        token: `${invitation.token}-again`,
        resendAvailableAt: new Date(Date.now() + 60_000).toISOString(),
      });
      return json(this.response(invitation));
    }
    if (invitation.status !== 'PENDING') return fail(409, `INVITATION_${invitation.status}`);
    invitation.status = 'REVOKED';
    return NOTHING();
  }

  /** Needs no user. */
  preview(token: string | undefined): Response {
    const invitation = this.invitations.find((one) => one.token === token);
    if (!invitation) return fail(400, 'INVALID_TOKEN');
    if (invitation.status !== 'PENDING') return fail(409, `INVITATION_${invitation.status}`);
    return json({ ...this.offer(invitation), email: invitation.email });
  }

  private offer({ id, workspaceId, role }: FakeInvitation) {
    const workspace = this.workspaces.find((one) => one.id === workspaceId);
    return {
      id,
      workspaceName: workspace?.name ?? '',
      role,
      invitedBy: { firstName: 'Ann', lastName: 'Example' },
      expiresAt: '2030-01-08T12:00:00.000Z',
    };
  }

  private routeReceived(
    { body, userId }: Request,
    id: string | undefined,
    action: string | undefined,
  ): Response {
    const person = this.findPerson(userId);
    if (!id) {
      if (this.isConfirmationOld) return fail(403, 'EMAIL_CONFIRMATION_REQUIRED');
      const list: ReceivedInvitationResponse[] = this.invitations
        .filter(({ email, status }) => email === person?.email && status === 'PENDING')
        .map((one) => ({
          ...this.offer(one),
          confirmationRequired: one.confirmationRequired,
        }));
      return json(list);
    }
    const invitation = this.invitations.find((one) => one.id === id);
    const workspace = this.workspaces.find((one) => one.id === invitation?.workspaceId);
    if (!invitation || !workspace) return fail(404, 'INVITATION_NOT_FOUND');
    if (body.token !== undefined && body.token !== invitation.token) {
      return fail(400, 'INVALID_TOKEN');
    }
    if (invitation.email !== person?.email) return fail(403, 'WRONG_ACCOUNT');
    if (action === 'accept' && !body.token && invitation.confirmationRequired) {
      return fail(403, 'EMAIL_CONFIRMATION_REQUIRED');
    }
    if (invitation.status === 'ACCEPTED' && action === 'accept' && workspace.roles.has(userId)) {
      return json(this.describe(workspace, userId));
    }
    if (invitation.status !== 'PENDING') return fail(409, `INVITATION_${invitation.status}`);
    if (action === 'decline') {
      invitation.status = 'DECLINED';
      return NOTHING();
    }
    invitation.status = 'ACCEPTED';
    workspace.roles.set(userId, invitation.role);
    return json(this.describe(workspace, userId));
  }
}
