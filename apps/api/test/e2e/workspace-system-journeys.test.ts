import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { WorkspaceRole } from '@nodewatch/shared';
import { BackgroundTasksService } from '../../src/common/background/background-tasks.service.js';
import { Client, PASSWORD } from '../client.js';
import { startApp } from '../support.js';
import {
  accept,
  config,
  db,
  eventsOf,
  invitationEmails,
  invite,
  invited,
  latestToken,
  list,
  mail,
  members,
  open,
  passTime,
  type Person,
  person,
  received,
  resend,
  revoke,
  running,
  send,
  startFixtures,
  stopFixtures,
  workspaceOf,
} from '../workspace-fixtures.js';

/**
 * Whole stories through the API, PostgreSQL and SMTP. Members join only by invitation here. The
 * database is changed directly only to let time pass and to create work, which has no endpoints.
 */
const NAME = 'Engineering';
const DAY = 24 * 60 * 60;
const confirmed = { workspaceName: NAME, currentPassword: PASSWORD };
const address = () => `invited-${randomUUID()}@example.test`;

before(() => startFixtures());
after(stopFixtures);

async function joinByEmail(
  inviter: Person,
  workspace: string,
  role: WorkspaceRole,
  guest?: Person,
): Promise<Person> {
  const joining = guest ?? (await person());
  const id = await invited(inviter, workspace, joining.client.email, role);
  const token = await latestToken(joining.client.email);
  const { status, json } = await accept(joining, id, token);
  assert.deepEqual([status, json['role']], [200, role]);
  return joining;
}

async function team() {
  const owner = await person();
  const workspace = await workspaceOf(owner, NAME);
  const admin = await joinByEmail(owner, workspace, 'ADMIN');
  const member = await joinByEmail(admin, workspace, 'MEMBER');
  const viewer = await joinByEmail(admin, workspace, 'VIEWER');
  return { owner, workspace, admin, member, viewer };
}

const rolesOf = async (workspace: string) =>
  Object.fromEntries((await members(workspace)).map(({ userId, role }) => [userId, role]));
const countEvents = async (workspace: string) => {
  const counts: Record<string, number> = {};
  for (const { type } of await eventsOf(workspace)) counts[type] = (counts[type] ?? 0) + 1;
  return counts;
};
const errorOf = ({ status, json }: Awaited<ReturnType<typeof send>>) => [status, json['code']];
const memberPath = (workspace: string, { id }: Person) => `workspaces/${workspace}/members/${id}`;
const lastEmail = async (guest: Person) => {
  await running.app.get(BackgroundTasksService).idle();
  return mail.sentTo(guest.client.email).at(-1);
};
const tokenIn = (text = '') => /\?token=([\w-]+)/.exec(text)?.[1];

test('A: a workspace grows by invitations to every role', async () => {
  const { owner, workspace, admin, member, viewer } = await team();
  assert.deepEqual(await rolesOf(workspace), {
    [owner.id]: 'OWNER',
    [admin.id]: 'ADMIN',
    [member.id]: 'MEMBER',
    [viewer.id]: 'VIEWER',
  });
  assert.deepEqual(await countEvents(workspace), {
    WORKSPACE_CREATED: 1,
    INVITATION_CREATED: 3,
    INVITATION_ACCEPTED: 3,
    MEMBER_JOINED: 3,
  });
  for (const [guest, role] of [
    [admin, 'Admin'],
    [member, 'Member'],
    [viewer, 'Viewer'],
  ] as const) {
    const [email, ...others] = await invitationEmails(guest.client.email);
    assert.ok(email && others.length === 0);
    for (const version of [email.html, email.text]) {
      assert.ok(version.includes(NAME) && version.includes(role), role);
    }
  }
  const { json } = await send(viewer, 'GET', `workspaces/${workspace}/members`);
  const visible = (json['items'] as { userId: string; email: string | null }[]).filter(
    ({ email }) => email,
  );
  assert.deepEqual(
    visible.map(({ userId }) => userId),
    [viewer.id],
  );
});

test('B: people have different rights in several workspaces at the same time', async () => {
  const first = await team();
  const { member, viewer, owner } = first;
  // The member of the first workspace owns the second one, where the first owner only looks on.
  const second = await workspaceOf(member, 'Operations');
  await joinByEmail(member, second, 'VIEWER', owner);
  await joinByEmail(member, second, 'ADMIN', viewer);

  for (const [who, roles] of [
    [owner, { [NAME]: 'OWNER', Operations: 'VIEWER' }],
    [member, { [NAME]: 'MEMBER', Operations: 'OWNER' }],
    [viewer, { [NAME]: 'VIEWER', Operations: 'ADMIN' }],
  ] as const) {
    const roleByName = (await list(who)).map((item) => [item['name'], item['role']]);
    assert.deepEqual(Object.fromEntries(roleByName), roles);
  }
  // Both at once, so that a role kept in the process would show up.
  const answers = await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      invite(viewer, index % 2 ? second : first.workspace, address()),
    ),
  );
  assert.deepEqual(
    answers.map(({ status }) => status),
    Array.from({ length: 10 }, (_, index) => (index % 2 ? 201 : 403)),
  );
  // An invitation of one workspace does not exist in the other.
  const id = await invited(member, second, address());
  assert.deepEqual(errorOf(await revoke(owner, first.workspace, id)), [
    404,
    'INVITATION_NOT_FOUND',
  ]);
  assert.equal((await members(first.workspace)).length, 4);
});

test('C: new roles count from the next request on', async () => {
  const { owner, workspace, admin, member } = await team();
  const setRole = (who: Person, role: string) =>
    send(owner, 'PATCH', memberPath(workspace, who), { role });
  const token = member.client.accessToken;
  assert.equal((await invite(member, workspace, address())).status, 403);
  assert.equal((await setRole(member, 'ADMIN')).status, 200);
  const id = await invited(member, workspace, address());
  assert.equal((await setRole(member, 'VIEWER')).status, 200);
  assert.equal((await invite(member, workspace, address())).status, 403);
  assert.equal(member.client.accessToken, token, 'the same access token');
  const { revokedAt } = await db.workspaceInvitation.findFirstOrThrow({ where: { id } });
  assert.ok(revokedAt, 'the invitation ended with the role');

  assert.equal((await setRole(admin, 'MEMBER')).status, 200);
  assert.deepEqual(errorOf(await send(admin, 'DELETE', memberPath(workspace, member))), [
    403,
    'PERMISSION_DENIED',
  ]);
});

test('D: a transfer moves all rights and ends invitations for admins', async () => {
  const { owner, workspace, admin } = await team();
  const [futureAdmin, futureMember] = [await person(), await person()];
  const adminOffer = await invited(owner, workspace, futureAdmin.client.email, 'ADMIN');
  const memberOffer = await invited(owner, workspace, futureMember.client.email, 'MEMBER');
  const token = await latestToken(futureAdmin.client.email);
  const transfer = { ...confirmed, userId: admin.id };
  assert.equal(
    (await send(owner, 'POST', `workspaces/${workspace}/transfer`, transfer)).status,
    200,
  );

  const roles = await rolesOf(workspace);
  assert.deepEqual([roles[owner.id], roles[admin.id]], ['ADMIN', 'OWNER']);
  assert.deepEqual(errorOf(await accept(futureAdmin, adminOffer, token)), [
    409,
    'INVITATION_REVOKED',
  ]);
  assert.equal((await accept(futureMember, memberOffer)).status, 200);
  // The previous owner has only the rights of an admin.
  assert.equal((await invite(owner, workspace, address(), 'ADMIN')).status, 403);
  assert.equal(
    (await send(owner, 'POST', `workspaces/${workspace}/delete`, confirmed)).status,
    403,
  );
  assert.equal((await send(owner, 'DELETE', memberPath(workspace, admin))).status, 403);
  assert.equal((await send(admin, 'DELETE', memberPath(workspace, owner))).status, 200);
  assert.equal((await open(owner, workspace)).status, 404);
});

test('E: a removed member loses the work, and the history stays true', async () => {
  const { owner, workspace: workspaceId, member } = await team();
  const assigneeId = member.id;
  const finished = await db.task.create({
    data: { workspaceId, title: 'Finished', state: 'DONE', assigneeId, completedById: assigneeId },
  });
  const unfinished = await db.task.create({ data: { workspaceId, title: 'Open', assigneeId } });
  const asset = await db.asset.create({
    data: { workspaceId, name: 'Server', kind: 'SERVER', ownerId: member.id },
  });
  const removed = await send(owner, 'DELETE', memberPath(workspaceId, member));
  assert.deepEqual(removed.json, { unassignedTasks: 1, assetsWithoutOwner: 1 });
  const taskOf = (id: string) => db.task.findFirstOrThrow({ where: { id } });
  assert.deepEqual(
    [(await taskOf(finished.id)).assigneeId, (await taskOf(finished.id)).completedById],
    [null, member.id],
  );
  assert.equal((await taskOf(unfinished.id)).assigneeId, null);
  assert.equal((await db.asset.findFirstOrThrow({ where: { id: asset.id } })).ownerId, null);
  assert.equal((await open(member, workspaceId)).status, 404);

  // The pause between two emails to one address also applies here.
  const earlier = await db.workspaceInvitation.findFirstOrThrow({
    where: { workspaceId, email: member.client.email },
  });
  await passTime(earlier.id, 61);
  // Coming back gives access, but neither the old work nor a second history.
  await joinByEmail(owner, workspaceId, 'MEMBER', member);
  assert.equal((await taskOf(unfinished.id)).assigneeId, null);
  const own = (await eventsOf(workspaceId)).filter(({ targetId }) => targetId === member.id);
  assert.deepEqual(
    own.map(({ type }) => type),
    ['MEMBER_JOINED', 'MEMBER_REMOVED', 'MEMBER_JOINED'],
  );
});

test('F: a restored workspace has its members and content, but no invitations', async () => {
  const { owner, workspace, admin, viewer } = await team();
  const guest = await person();
  const id = await invited(admin, workspace, guest.client.email);
  const token = await latestToken(guest.client.email);
  await db.task.create({ data: { workspaceId: workspace, title: 'Review' } });
  const before = await rolesOf(workspace);
  assert.equal(
    (await send(owner, 'POST', `workspaces/${workspace}/delete`, confirmed)).status,
    200,
  );
  assert.deepEqual(await list(viewer), []);
  const restore = `deleted-workspaces/${workspace}/restore`;
  assert.equal((await send(owner, 'POST', restore, { currentPassword: PASSWORD })).status, 200);

  assert.deepEqual(await rolesOf(workspace), before);
  assert.equal(await db.task.count({ where: { workspaceId: workspace } }), 1);
  assert.equal((await open(viewer, workspace)).status, 200);
  assert.deepEqual(errorOf(await accept(guest, id, token)), [409, 'INVITATION_REVOKED']);
  assert.deepEqual((await received(guest)).json, []);
  const { INVITATION_REVOKED, WORKSPACE_DELETED, WORKSPACE_RESTORED } =
    await countEvents(workspace);
  assert.deepEqual([INVITATION_REVOKED, WORKSPACE_DELETED, WORKSPACE_RESTORED], [1, 1, 1]);
});

test('G: a workspace never gets more people than allowed', async () => {
  const LIMIT = 6;
  const limited = await startApp(config({ WORKSPACE_MAX_PEOPLE: String(LIMIT) }));
  try {
    const url = `${limited.baseUrl}/api/v1/auth`;
    const owner = await person({ url });
    const workspace = await workspaceOf(owner, NAME);
    const guests = await Promise.all(Array.from({ length: 9 }, () => person({ url })));
    const answers = await Promise.all(
      guests.map(({ client }) => invite(owner, workspace, client.email)),
    );
    const accepted = answers.flatMap(({ status, json }, index) => {
      const guest = guests[index];
      return status === 201 && guest ? [{ guest, id: json['id'] as string }] : [];
    });
    assert.equal(accepted.length, LIMIT - 1);
    for (const { status, json } of answers.filter(({ status }) => status !== 201)) {
      assert.deepEqual([status, json['code']], [409, 'MEMBER_LIMIT_REACHED']);
      assert.match(json['message'] as string, new RegExp(`\\b${LIMIT}\\b`));
    }

    // The workspace is full, and still everybody who is invited gets in, while others try.
    const [declining, expiring, ...joining] = accepted;
    assert.ok(declining && expiring);
    const results = await Promise.all([
      ...joining.map(({ guest, id }) => accept(guest, id)),
      ...Array.from({ length: 4 }, () => invite(owner, workspace, address())),
    ]);
    assert.deepEqual(
      results.map(({ status }) => status),
      [200, 200, 200, 409, 409, 409, 409],
    );

    // Declined, expired and revoked invitations give their place back.
    assert.equal((await invite(owner, workspace, address())).status, 409);
    const path = `invitations/${declining.id}/decline`;
    assert.equal((await send(declining.guest, 'POST', path)).status, 204);
    const revoked = await invited(owner, workspace, address());
    assert.equal((await invite(owner, workspace, address())).status, 409);
    await passTime(expiring.id, 7 * DAY);
    await invited(owner, workspace, address());
    assert.equal((await resend(owner, workspace, expiring.id)).status, 409);
    assert.equal((await revoke(owner, workspace, revoked)).status, 204);
    assert.equal((await resend(owner, workspace, expiring.id)).status, 200);
  } finally {
    await limited.app.close();
  }
});

test('G: a lowered limit keeps members, but lets nobody in', async () => {
  const { owner, workspace } = await team();
  const guest = await person();
  const id = await invited(owner, workspace, guest.client.email);
  const limited = await startApp(config({ WORKSPACE_MAX_PEOPLE: '4' }));
  try {
    const elsewhere = new Client(guest.client.email, `${limited.baseUrl}/api/v1/auth`);
    assert.equal((await elsewhere.login()).status, 200);
    const refused = await accept({ id: guest.id, client: elsewhere }, id);
    assert.deepEqual(errorOf(refused), [409, 'MEMBER_LIMIT_REACHED']);
    assert.equal((await members(workspace)).length, 4);
  } finally {
    await limited.app.close();
  }
  assert.equal((await accept(guest, id)).status, 200, 'the invitation stays valid');
});

test('H: an invitation expires, comes again, fails, is cancelled and is accepted at last', async () => {
  const { owner, workspace } = await team();
  const guest = await person();
  const { email } = guest.client;
  const id = await invited(owner, workspace, email, 'ADMIN');
  const first = await latestToken(email);
  await passTime(id, 7 * DAY);
  assert.deepEqual(errorOf(await accept(guest, id, first)), [409, 'INVITATION_EXPIRED']);

  mail.reply = 'permanent failure';
  try {
    assert.equal((await resend(owner, workspace, id)).status, 200);
    await running.app.get(BackgroundTasksService).idle();
  } finally {
    mail.reply = 'accept';
  }
  const listed = await send(owner, 'GET', `workspaces/${workspace}/invitations?status=PENDING`);
  const [item] = listed.json['items'] as Record<string, unknown>[];
  assert.deepEqual([item?.['id'], item?.['delivery']], [id, 'FAILED']);

  assert.equal((await revoke(owner, workspace, id)).status, 204);
  await passTime(id, 61);
  const again = await invited(owner, workspace, email, 'ADMIN');
  await latestToken(email); // Waits for the email.
  // The guest does not use the link, but opens the application and confirms the address.
  assert.deepEqual(errorOf(await accept(guest, again)), [403, 'EMAIL_CONFIRMATION_REQUIRED']);
  await db.emailVerificationToken.deleteMany({ where: { userId: guest.id } });
  assert.equal((await guest.client.send('POST', 'confirm-email')).status, 202);
  const token = tokenIn((await lastEmail(guest))?.text);
  assert.equal((await guest.client.send('POST', 'verify-email', { token })).status, 200);
  assert.equal((await accept(guest, again)).json['role'], 'ADMIN');
});

test('I: a new password ends all sessions, but no membership', async () => {
  const { owner, workspace, admin, member } = await team();
  const elsewhere = await admin.client.signInElsewhere();
  assert.equal(
    (await admin.client.send('POST', 'forgot-password', { email: admin.client.email })).status,
    202,
  );
  const token = tokenIn((await lastEmail(admin))?.text);
  const password = `new ${PASSWORD}`;
  const reset = await new Client().send('POST', 'reset-password', {
    token,
    newPassword: password,
  });
  assert.equal(reset.status, 200, reset.text);
  for (const client of [admin.client, elsewhere]) {
    assert.equal((await open({ id: admin.id, client }, workspace)).status, 401);
  }
  assert.equal((await admin.client.login()).status, 401);
  assert.equal((await admin.client.login(password)).status, 200);
  assert.equal((await open(admin, workspace)).json['role'], 'ADMIN');

  // The same browser changes to another account. Nothing of the first one is left.
  const shared = admin.client;
  assert.equal((await shared.send('POST', 'logout')).status, 204);
  const { status, json } = await shared.send('POST', 'login', {
    email: member.client.email,
    password: PASSWORD,
  });
  assert.equal(status, 200);
  assert.ok(json['accessToken']);
  const switched = { id: member.id, client: shared };
  assert.equal((await open(switched, workspace)).json['role'], 'MEMBER');
  assert.equal((await invite(switched, workspace, address())).status, 403);
  assert.equal((await rolesOf(workspace))[owner.id], 'OWNER');
});
