import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import type { WorkspaceRole } from '@nodewatch/shared';
import { InvitationCleanupService } from '../../src/modules/workspaces/invitations/invitation-cleanup.service.js';
import { PASSWORD } from '../client.js';
import { startApp } from '../support.js';
import {
  accept,
  config,
  db,
  decline,
  eventsOf,
  invite,
  invited,
  join,
  latestToken,
  mail,
  members,
  open,
  passTime,
  type Person,
  person,
  received,
  resend,
  revoke,
  ROLES,
  running,
  send,
  startFixtures,
  stopFixtures,
  workspaceOf,
} from '../workspace-fixtures.js';

const DAY = 24 * 60 * 60;
const NAME = 'Engineering';

before(() => startFixtures());
after(stopFixtures);

const address = () => `invited-${randomUUID()}@example.test`;
const listOf = async (actor: Person, workspace: string, query = '') => {
  const { status, json } = await send(actor, 'GET', `workspaces/${workspace}/invitations${query}`);
  assert.equal(status, 200);
  return json as { items: Record<string, unknown>[]; nextCursor: string | null };
};
const statusOf = async (actor: Person, workspace: string, id: string) =>
  (await listOf(actor, workspace)).items.find((item) => item['id'] === id)?.['status'];
const setRole = (actor: Person, workspace: string, id: string, role: string) =>
  send(actor, 'PATCH', `workspaces/${workspace}/members/${id}`, { role });
const removeMember = (actor: Person, workspace: string, id: string) =>
  send(actor, 'DELETE', `workspaces/${workspace}/members/${id}`);

function assertError(
  { status, json }: Awaited<ReturnType<typeof send>>,
  expected: number,
  code: string,
  name = code,
) {
  assert.deepEqual([status, json['code']], [expected, code], name);
}

async function team() {
  const people = (await Promise.all(ROLES.map(() => person()))) as [Person, Person, Person, Person];
  const [OWNER, ADMIN, MEMBER, VIEWER] = people;
  const workspace = await workspaceOf(OWNER, NAME);
  await join(workspace, ADMIN, 'ADMIN');
  await join(workspace, MEMBER, 'MEMBER');
  await join(workspace, VIEWER, 'VIEWER');
  return { workspace, OWNER, ADMIN, MEMBER, VIEWER };
}

/** Written by hand from the approved rules. */
const OFFERS: Record<WorkspaceRole, string[]> = {
  OWNER: ['ADMIN', 'MEMBER', 'VIEWER'],
  ADMIN: ['MEMBER', 'VIEWER'],
  MEMBER: [],
  VIEWER: [],
};

describe('permissions', () => {
  for (const actorRole of ROLES) {
    test(`${actorRole} can offer ${OFFERS[actorRole].join(', ') || 'nothing'}`, async () => {
      const { workspace, ...people } = await team();
      const actor = people[actorRole];
      for (const role of ['ADMIN', 'MEMBER', 'VIEWER']) {
        const allowed = OFFERS[actorRole].includes(role);
        const created = await invite(actor, workspace, address(), role);
        assert.equal(created.status, allowed ? 201 : 403, `create ${role}`);
        if (!allowed) assert.equal(created.json['code'], 'PERMISSION_DENIED');

        const id = await invited(people.OWNER, workspace, address(), role);
        await passTime(id, 61);
        const events = (await eventsOf(workspace)).length;
        const again = await resend(actor, workspace, id);
        assert.equal(again.status, allowed ? 200 : 403, `resend ${role}`);
        const revoked = await revoke(actor, workspace, id);
        assert.equal(revoked.status, allowed ? 204 : 403, `revoke ${role}`);
        assert.equal((await eventsOf(workspace)).length, events + (allowed ? 2 : 0));
      }
      const list = await send(actor, 'GET', `workspaces/${workspace}/invitations`);
      assert.equal(list.status, OFFERS[actorRole].length > 0 ? 200 : 403);
      const owner = await invite(actor, workspace, address(), 'OWNER');
      assert.equal(owner.status, OFFERS[actorRole].length > 0 ? 400 : 403);
    });
  }

  test('other workspaces cannot be reached', async () => {
    const [mine, theirs] = [await team(), await team()];
    const id = await invited(theirs.OWNER, theirs.workspace, address());
    for (const answer of [
      await send(mine.OWNER, 'GET', `workspaces/${theirs.workspace}/invitations`),
      await invite(mine.OWNER, theirs.workspace, address()),
      await resend(mine.OWNER, theirs.workspace, id),
      await revoke(mine.OWNER, theirs.workspace, id),
    ]) {
      assertError(answer, 404, 'WORKSPACE_NOT_FOUND');
    }
    for (const unknown of [id, randomUUID(), 'invalid']) {
      const { OWNER, workspace } = mine;
      assertError(await resend(OWNER, workspace, unknown), 404, 'INVITATION_NOT_FOUND');
      assertError(await revoke(OWNER, workspace, unknown), 404, 'INVITATION_NOT_FOUND');
    }
    assert.equal(await statusOf(theirs.OWNER, theirs.workspace, id), 'PENDING');
    assert.deepEqual((await listOf(mine.OWNER, mine.workspace)).items, []);
  });
});

describe('inviting', () => {
  test('answers the same for known and unknown addresses', async () => {
    const { workspace, OWNER } = await team();
    const known = await person();
    const answers = [];
    for (const email of [known.client.email, address()]) {
      const { status, json } = await invite(OWNER, workspace, `  ${email.toUpperCase()} `);
      assert.equal(status, 201);
      const { id, createdAt, lastSentAt, resendAvailableAt, expiresAt, ...rest } = json;
      assert.equal(typeof id, 'string');
      assert.equal(lastSentAt, createdAt);
      const time = (value: unknown) =>
        (Date.parse(value as string) - Date.parse(createdAt as string)) / 1000;
      assert.equal(time(resendAvailableAt), 60);
      assert.equal(time(expiresAt), 7 * DAY);
      assert.equal(rest['email'], email, 'normalized');
      answers.push({ ...rest, email: '' });
    }
    assert.deepEqual(answers[0], answers[1]);
    assert.deepEqual(answers[0], {
      email: '',
      role: 'MEMBER',
      status: 'PENDING',
      delivery: 'PENDING',
      invitedBy: { userId: OWNER.id, firstName: 'Alex', lastName: 'Morgan' },
    });
  });

  test('rejects invalid data', async () => {
    const { workspace, OWNER } = await team();
    const email = address();
    for (const body of [
      {},
      { email },
      { role: 'MEMBER' },
      { email: 'invalid', role: 'MEMBER' },
      { email: `a@b.example, ${email}`, role: 'MEMBER' },
      { email: `${email}\r\nBcc: x@example.test`, role: 'MEMBER' },
      { email: 'jörg@example.test', role: 'MEMBER' },
      { email: `${'x'.repeat(250)}@example.test`, role: 'MEMBER' },
      { email: [email], role: 'MEMBER' },
      { email, role: 'member' },
      { email, role: 'MEMBER', workspaceId: randomUUID() },
      { email, role: 'MEMBER', expiresAt: '2099-01-01' },
    ]) {
      const answer = await send(OWNER, 'POST', `workspaces/${workspace}/invitations`, body);
      assertError(answer, 400, 'VALIDATION_ERROR', JSON.stringify(body));
    }
    assert.equal(await db.workspaceInvitation.count({ where: { workspaceId: workspace } }), 0);
  });

  test('is refused for members and for a second pending invitation', async () => {
    const { workspace, OWNER, ADMIN, VIEWER } = await team();
    const events = (await eventsOf(workspace)).length;
    for (const { client } of [OWNER, VIEWER]) {
      assertError(await invite(OWNER, workspace, client.email), 409, 'ALREADY_MEMBER');
    }
    const email = address();
    const id = await invited(OWNER, workspace, email);
    // The pause for the recipient comes first, and the pending invitation after it.
    assertError(await invite(ADMIN, workspace, email), 429, 'INVITATION_RECENTLY_SENT');
    await passTime(id, 61);
    assertError(await invite(ADMIN, workspace, email), 409, 'INVITATION_PENDING');
    assert.equal((await eventsOf(workspace)).length, events + 1);
    // Another workspace is not affected.
    const other = await team();
    await invited(other.OWNER, other.workspace, email);
  });

  test('twice at the same time creates one invitation', async () => {
    const { workspace, OWNER, ADMIN } = await team();
    const email = address();
    const answers = await Promise.all([
      invite(OWNER, workspace, email),
      invite(ADMIN, workspace, email),
      invite(OWNER, workspace, email),
    ]);
    assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 429, 429]);
    assert.equal(await db.workspaceInvitation.count({ where: { email } }), 1);
  });

  test('replaces an expired invitation, whose link stays invalid', async () => {
    const { workspace, OWNER } = await team();
    const guest = await person();
    const old = await invited(OWNER, workspace, guest.client.email, 'ADMIN');
    const token = await latestToken(guest.client.email);
    await passTime(old, 7 * DAY);
    assert.equal(await statusOf(OWNER, workspace, old), 'EXPIRED');
    const id = await invited(OWNER, workspace, guest.client.email, 'VIEWER');
    assert.deepEqual(
      (await listOf(OWNER, workspace)).items.map((item) => item['id']),
      [id],
    );
    assertError(await accept(guest, old, token), 404, 'INVITATION_NOT_FOUND');
    assertError(await accept(guest, id, token), 400, 'INVALID_TOKEN');
    assert.equal((await accept(guest, id)).json['role'], 'VIEWER');
  });

  test('stops at 200 members and pending invitations', async () => {
    const { workspace, OWNER } = await team();
    const expired = await invited(OWNER, workspace, address());
    await passTime(expired, 7 * DAY);
    await db.$executeRaw`
      INSERT INTO "WorkspaceInvitation" ("workspaceId", id, email, role, "tokenDigest", "invitedById", "expiresAt")
      SELECT ${workspace}::uuid, gen_random_uuid(), g || '@limit.test', 'VIEWER', ${workspace} || g, ${OWNER.id}::uuid, now() + interval '1 day'
      FROM generate_series(1, 195) g`;
    const last = await invited(OWNER, workspace, address());
    assertError(await invite(OWNER, workspace, address()), 409, 'MEMBER_LIMIT_REACHED');
    assertError(await resend(OWNER, workspace, expired), 409, 'MEMBER_LIMIT_REACHED');
    assert.equal((await revoke(OWNER, workspace, last)).status, 204);
    await invited(OWNER, workspace, address());
  });
});

describe('the list of invitations', () => {
  test('has pages, filters and no secrets', async () => {
    const { workspace, OWNER } = await team();
    const guest = await person();
    const ids: string[] = [];
    for (const email of [address(), address(), address(), guest.client.email, address()]) {
      ids.unshift(await invited(OWNER, workspace, email));
    }
    const [revoked = '', declined = '', expired = '', pending = ''] = ids;
    await revoke(OWNER, workspace, revoked);
    await decline(guest, declined);
    // Equal creation times, so that the ID decides.
    await db.$executeRaw`UPDATE "WorkspaceInvitation" SET "createdAt" = '2026-01-01' WHERE "workspaceId" = ${workspace}::uuid`;
    await passTime(expired, 7 * DAY);

    const all = await listOf(OWNER, workspace);
    assert.equal(all.items.length, 5);
    const digests = await db.workspaceInvitation.findMany({ where: { workspaceId: workspace } });
    for (const { tokenDigest } of digests) assert.ok(!JSON.stringify(all).includes(tokenDigest));
    for (const item of all.items) {
      assert.deepEqual(Object.keys(item).sort(), [
        'createdAt',
        'delivery',
        'email',
        'expiresAt',
        'id',
        'invitedBy',
        'lastSentAt',
        'resendAvailableAt',
        'role',
        'status',
      ]);
    }
    for (const limit of [1, 2, 5]) {
      const seen: unknown[] = [];
      let cursor: string | null = '';
      while (cursor !== null) {
        const query: string = `?limit=${limit}${cursor && `&cursor=${cursor}`}`;
        const page = await listOf(OWNER, workspace, query);
        seen.push(...page.items);
        cursor = page.nextCursor;
      }
      assert.deepEqual(seen, all.items);
    }
    for (const [status, expectedIds] of [
      ['REVOKED', [revoked]],
      ['DECLINED', [declined]],
      ['EXPIRED', [expired]],
      ['ACCEPTED', []],
    ] as const) {
      const { items } = await listOf(OWNER, workspace, `?status=${status}`);
      assert.deepEqual(
        items.map(({ id }) => id),
        expectedIds,
      );
    }
    const stillPending = (await listOf(OWNER, workspace, '?status=PENDING')).items;
    assert.equal(stillPending.length, 2);
    assert.ok(stillPending.some(({ id }) => id === pending));

    const forged = Buffer.from(`["now","${randomUUID()}"]`).toString('base64url');
    const impossible = Buffer.from(
      JSON.stringify(['0000-01-01T00:00:00.000Z', randomUUID()]),
    ).toString('base64url');
    const cursors = ['cursor=x', `cursor=${forged}`, `cursor=${impossible}`];
    for (const query of ['status=OPEN', 'limit=0', ...cursors, 'email=a']) {
      const path = `workspaces/${workspace}/invitations?${query}`;
      assertError(await send(OWNER, 'GET', path), 400, 'VALIDATION_ERROR', query);
    }
  });
});

describe('sending again', () => {
  test('waits for the cooldown and starts a new period with a new inviter', async () => {
    const { workspace, OWNER, ADMIN } = await team();
    const guest = await person();
    const { email } = guest.client;
    const id = await invited(OWNER, workspace, email);
    const first = await latestToken(email);
    const early = await ADMIN.client.send(
      'POST',
      `../workspaces/${workspace}/invitations/${id}/resend`,
    );
    assertError(early, 429, 'INVITATION_RECENTLY_SENT');
    assert.equal(await latestToken(email), first);

    await passTime(id, 61);
    const { status, json } = await resend(ADMIN, workspace, id);
    assert.equal(status, 200);
    assert.equal(json['id'], id);
    assert.equal((json['invitedBy'] as { userId: string }).userId, ADMIN.id);
    const period =
      Date.parse(json['expiresAt'] as string) - Date.parse(json['lastSentAt'] as string);
    assert.equal(period, 7 * DAY * 1000);

    const second = await latestToken(email);
    assert.notEqual(second, first);
    assertError(await accept(guest, id, first), 400, 'INVALID_TOKEN');
    assertError(
      await send(guest, 'POST', 'invitations/preview', { token: first }),
      400,
      'INVALID_TOKEN',
    );
    assert.equal((await accept(guest, id, second)).status, 200);
    assertError(await resend(OWNER, workspace, id), 409, 'INVITATION_ACCEPTED');
  });

  test('tells the client how long to wait', async () => {
    const { workspace, OWNER } = await team();
    const id = await invited(OWNER, workspace, address());
    const response = await fetch(
      `${running.baseUrl}/api/v1/workspaces/${workspace}/invitations/${id}/resend`,
      { method: 'POST', headers: { Authorization: `Bearer ${OWNER.client.accessToken}` } },
    );
    assert.equal(response.status, 429);
    const seconds = Number(response.headers.get('retry-after'));
    assert.ok(seconds > 50 && seconds <= 60, String(seconds));
  });

  test('renews an expired invitation, but no closed one', async () => {
    const { workspace, OWNER } = await team();
    const guest = await person();
    const id = await invited(OWNER, workspace, guest.client.email);
    await passTime(id, 8 * DAY);
    assertError(await revoke(OWNER, workspace, id), 409, 'INVITATION_EXPIRED');
    assertError(await accept(guest, id), 409, 'INVITATION_EXPIRED');
    assert.equal((await resend(OWNER, workspace, id)).json['status'], 'PENDING');
    assert.equal((await decline(guest, id)).status, 204);
    await passTime(id, 61);
    assertError(await resend(OWNER, workspace, id), 409, 'INVITATION_DECLINED');
    assertError(await revoke(OWNER, workspace, id), 409, 'INVITATION_DECLINED');
  });

  test('revoking and inviting again does not avoid the cooldown or the daily limit', async () => {
    const { workspace, OWNER } = await team();
    const email = address();
    for (let count = 1; count <= 5; count++) {
      const id = await invited(OWNER, workspace, email);
      assert.equal((await revoke(OWNER, workspace, id)).status, 204);
      assertError(await invite(OWNER, workspace, email), 429, 'INVITATION_RECENTLY_SENT');
      await passTime(id, 61);
    }
    assertError(await invite(OWNER, workspace, email), 429, 'INVITATION_RECIPIENT_LIMIT');
    // A restarted or second process knows the same history.
    const { app, baseUrl } = await startApp(config());
    try {
      const response = await fetch(`${baseUrl}/api/v1/workspaces/${workspace}/invitations`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${OWNER.client.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, role: 'MEMBER' }),
      });
      assert.equal(response.status, 429);
    } finally {
      await app.close();
    }
    await invited(OWNER, workspace, address());
  });
});

test('emails are limited for each user, workspace and recipient', async () => {
  const { app, baseUrl } = await startApp(
    config({
      INVITATION_LIMIT_PER_USER: '2',
      INVITATION_LIMIT_PER_WORKSPACE: '3',
      INVITATION_RECIPIENT_LIMIT: '2',
    }),
  );
  try {
    const url = `${baseUrl}/api/v1/auth`;
    const [owner, admin] = [await person({ url }), await person({ url })];
    const workspace = await workspaceOf(owner);
    await join(workspace, admin, 'ADMIN');
    const email = address();
    const id = await invited(owner, workspace, email);
    // New and repeated invitations share a counter.
    assertError(await resend(owner, workspace, id), 429, 'INVITATION_RECENTLY_SENT');
    assertError(await invite(owner, workspace, address()), 429, 'RATE_LIMITED');
    await invited(admin, workspace, address());
    assertError(await invite(admin, workspace, address()), 429, 'RATE_LIMITED');

    const others = [await person({ url }), await person({ url })] as const;
    await invited(others[0], await workspaceOf(others[0]), email);
    const third = await invite(others[1], await workspaceOf(others[1]), email);
    // Does not tell that other workspaces have invited this address.
    assertError(third, 429, 'RATE_LIMITED');
  } finally {
    await app.close();
  }
});

describe('answering', () => {
  test('needs the account with the invited address', async () => {
    const { workspace, OWNER, MEMBER } = await team();
    const [guest, stranger] = [await person(), await person()];
    const id = await invited(OWNER, workspace, guest.client.email);
    const token = await latestToken(guest.client.email);
    for (const answer of [accept, decline]) {
      // Without the link, a stranger does not learn that the invitation exists.
      assertError(await answer(stranger, id), 404, 'INVITATION_NOT_FOUND');
      assertError(await answer(stranger, id, 'wrong'), 404, 'INVITATION_NOT_FOUND');
      assertError(await answer(MEMBER, id), 404, 'INVITATION_NOT_FOUND');
      assertError(await answer(stranger, id, token), 403, 'WRONG_ACCOUNT');
      assertError(await answer(guest, randomUUID(), token), 404, 'INVITATION_NOT_FOUND');
      assertError(await answer(guest, 'invalid'), 404, 'INVITATION_NOT_FOUND');
      assertError(await answer(guest, id, 'wrong'), 400, 'INVALID_TOKEN');
    }
    const empty = await send(guest, 'POST', `invitations/${id}/accept`, { token: null });
    assertError(empty, 400, 'VALIDATION_ERROR');
    assert.deepEqual((await received(stranger)).json, []);
    assert.equal((await members(workspace)).length, 4);
  });

  test('needs a verified address, even with the link', async () => {
    const { workspace, OWNER } = await team();
    const guest = await person({ verified: false });
    const id = await invited(OWNER, workspace, guest.client.email);
    const token = await latestToken(guest.client.email);
    for (const answer of [
      await received(guest),
      await accept(guest, id),
      await accept(guest, id, token),
      await decline(guest, id, token),
    ]) {
      assertError(answer, 403, 'EMAIL_NOT_VERIFIED');
    }
  });

  test('needs a recent confirmation of the address or the link', async () => {
    const { workspace, OWNER } = await team();
    const [guest, other] = [await person(), await person()];
    const old = new Date(Date.now() - 90 * DAY * 1000);
    await db.user.updateMany({
      where: { id: { in: [guest.id, other.id] } },
      data: { emailVerifiedAt: old },
    });
    const id = await invited(OWNER, workspace, guest.client.email);
    const second = await invited(OWNER, workspace, other.client.email);
    for (const answer of [
      await received(guest),
      await accept(guest, id),
      await decline(guest, id),
    ]) {
      assertError(answer, 403, 'EMAIL_CONFIRMATION_REQUIRED');
    }
    // The link shows that the person can read the mailbox now.
    const token = await latestToken(other.client.email);
    assertError(await accept(other, second, 'old-link'), 400, 'INVALID_TOKEN');
    assert.equal((await accept(other, second, token)).status, 200);

    // Without the link, a new confirmation does. It keeps the date of the verification.
    // The account got an email when it was registered, a moment ago in this test.
    await db.emailVerificationToken.updateMany({
      where: { userId: guest.id },
      data: { createdAt: old },
    });
    const requested = await guest.client.send('POST', 'confirm-email');
    assert.equal(requested.status, 202);
    await latestToken(guest.client.email); // Waits for the emails.
    const message = mail.sentTo(guest.client.email).at(-1);
    assert.equal(message?.subject, 'Confirm your email address for Nodewatch');
    const link = /\/verify-email\?token=([\w-]+)/.exec(message.text)?.[1];
    assert.equal((await guest.client.send('POST', 'verify-email', { token: link })).status, 200);
    const user = await db.user.findUniqueOrThrow({ where: { id: guest.id } });
    assert.equal(user.emailVerifiedAt?.getTime(), old.getTime());
    assert.ok((user.emailConfirmedAt?.getTime() ?? 0) > Date.now() - 60_000);
    assert.equal((await received(guest)).status, 200);
    assert.equal((await accept(guest, id)).status, 200);
  });

  test('an admin needs the link or a confirmation after the latest email', async () => {
    const { workspace, OWNER } = await team();
    const guests = await Promise.all([person(), person(), person(), person()]);
    const ids: string[] = [];
    for (const { client } of guests) {
      ids.push(await invited(OWNER, workspace, client.email, 'ADMIN'));
    }
    const [linked, fresh, declining, member] = guests;
    const [first = '', second = '', third = '', fourth = ''] = ids;
    const needsConfirmation = async (guest: Person) =>
      ((await received(guest)).json as unknown as Record<string, unknown>[]).map(
        (item) => item['confirmationRequired'],
      );
    const confirm = (guest: Person, emailConfirmedAt: Date) =>
      db.user.update({ where: { id: guest.id }, data: { emailConfirmedAt } });

    // Verified a moment ago, but before the invitation.
    assert.deepEqual(await needsConfirmation(linked), [true]);
    assertError(await accept(linked, first), 403, 'EMAIL_CONFIRMATION_REQUIRED');
    assert.equal((await members(workspace)).length, 4);
    assert.equal(
      (await accept(linked, first, await latestToken(linked.client.email))).json['role'],
      'ADMIN',
    );
    // Repeating an answer that got lost needs nothing.
    assert.equal((await accept(linked, first)).status, 200);

    await confirm(fresh, new Date());
    assert.deepEqual(await needsConfirmation(fresh), [false]);
    // Sending it again issues it again.
    await passTime(second, 61);
    assert.equal((await resend(OWNER, workspace, second)).status, 200);
    assertError(await accept(fresh, second), 403, 'EMAIL_CONFIRMATION_REQUIRED');
    await confirm(fresh, new Date());
    assert.equal((await accept(fresh, second)).status, 200);

    // Declining gives no access, so it needs no more than for the other roles.
    assert.equal((await decline(declining, third)).status, 204);

    await revoke(OWNER, workspace, fourth);
    await passTime(fourth, 61);
    const viewer = await invited(OWNER, workspace, member.client.email, 'VIEWER');
    assert.deepEqual(await needsConfirmation(member), [false]);
    assert.equal((await accept(member, viewer)).status, 200);
  });

  test('works once, and repeating it is harmless', async () => {
    const { workspace, OWNER } = await team();
    const guest = await person();
    const id = await invited(OWNER, workspace, guest.client.email, 'VIEWER');
    const token = await latestToken(guest.client.email);
    const { status, json } = await accept(guest, id, token);
    assert.equal(status, 200);
    assert.deepEqual(json, (await open(guest, workspace)).json);
    const events = await eventsOf(workspace);

    // A lost answer can be repeated. The current role counts, not the one of the invitation.
    await setRole(OWNER, workspace, guest.id, 'MEMBER');
    assert.equal((await accept(guest, id, token)).json['role'], 'MEMBER');
    assertError(await decline(guest, id), 409, 'INVITATION_ACCEPTED');
    assertError(
      await send(guest, 'POST', 'invitations/preview', { token }),
      409,
      'INVITATION_ACCEPTED',
    );

    // It never brings back somebody who was removed.
    assert.equal((await removeMember(OWNER, workspace, guest.id)).status, 200);
    assertError(await accept(guest, id, token), 409, 'INVITATION_ACCEPTED');
    assertError(await open(guest, workspace), 404, 'WORKSPACE_NOT_FOUND');
    assert.equal((await eventsOf(workspace)).length, events.length + 2, 'role and removal only');
    // A new invitation does.
    await passTime(id, 61);
    const again = await invited(OWNER, workspace, guest.client.email);
    assert.equal((await accept(guest, again)).status, 200);
  });

  test('declining ends the invitation and allows a new one', async () => {
    const { workspace, OWNER } = await team();
    const guest = await person();
    const id = await invited(OWNER, workspace, guest.client.email);
    assert.equal((await decline(guest, id)).status, 204);
    assert.equal((await decline(guest, id)).status, 204);
    assertError(await accept(guest, id), 409, 'INVITATION_DECLINED');
    assert.deepEqual((await received(guest)).json, []);
    assert.equal(await statusOf(OWNER, workspace, id), 'DECLINED');
    const declined = (await eventsOf(workspace)).filter(
      ({ type }) => type === 'INVITATION_DECLINED',
    );
    assert.equal(declined.length, 1);
    assert.equal(declined[0]?.actorId, guest.id);
    await passTime(id, 61);
    await invited(OWNER, workspace, guest.client.email);
  });

  test('somebody who is a member already stays as they are', async () => {
    const { workspace, OWNER } = await team();
    const guest = await person();
    const id = await invited(OWNER, workspace, guest.client.email, 'ADMIN');
    await join(workspace, guest, 'VIEWER');
    assert.deepEqual((await received(guest)).json, []);
    assertError(await accept(guest, id), 409, 'ALREADY_MEMBER');
    assertError(await resend(OWNER, workspace, id), 409, 'ALREADY_MEMBER');
    assert.equal((await open(guest, workspace)).json['role'], 'VIEWER');
    assert.equal((await revoke(OWNER, workspace, id)).status, 204);
  });
});

describe('the inviter', () => {
  const pendingOf = async (workspace: string) =>
    (
      await db.workspaceInvitation.findMany({
        where: { workspaceId: workspace, revokedAt: null },
        select: { id: true },
      })
    ).map(({ id }) => id);

  for (const [how, act] of Object.entries({
    demoted: ({ workspace, OWNER, ADMIN }: Awaited<ReturnType<typeof team>>) =>
      setRole(OWNER, workspace, ADMIN.id, 'MEMBER'),
    removed: ({ workspace, OWNER, ADMIN }: Awaited<ReturnType<typeof team>>) =>
      removeMember(OWNER, workspace, ADMIN.id),
    gone: ({ workspace, ADMIN }: Awaited<ReturnType<typeof team>>) =>
      send(ADMIN, 'POST', `workspaces/${workspace}/leave`),
  })) {
    test(`takes the own invitations along when ${how}`, async () => {
      const all = await team();
      const { workspace, OWNER, ADMIN } = all;
      const guest = await person();
      const kept = await invited(OWNER, workspace, address(), 'ADMIN');
      const lost = await invited(ADMIN, workspace, guest.client.email);
      const expired = await invited(ADMIN, workspace, address());
      await passTime(expired, 8 * DAY);
      const token = await latestToken(guest.client.email);
      assert.ok((await act(all)).status < 300);
      assert.deepEqual(await pendingOf(workspace), [kept]);
      assertError(await accept(guest, lost, token), 409, 'INVITATION_REVOKED');
      const revoked = (await eventsOf(workspace)).filter(
        ({ type }) => type === 'INVITATION_REVOKED',
      );
      assert.deepEqual(new Set(revoked.map(({ targetId }) => targetId)), new Set([lost, expired]));
      for (const { metadata } of revoked) {
        assert.deepEqual(metadata, { role: 'MEMBER', reason: 'INVITER_LOST_PERMISSION' });
      }
      // Getting the role back does not bring them back.
      if (how === 'demoted') {
        await setRole(OWNER, workspace, ADMIN.id, 'ADMIN');
        assertError(await accept(guest, lost, token), 409, 'INVITATION_REVOKED');
      }
    });
  }

  test('keeps what an admin may offer after a transfer of the ownership', async () => {
    const { workspace, OWNER, ADMIN } = await team();
    const asAdmin = await invited(OWNER, workspace, address(), 'ADMIN');
    const asMember = await invited(OWNER, workspace, address(), 'MEMBER');
    const body = { userId: ADMIN.id, workspaceName: NAME, currentPassword: PASSWORD };
    assert.equal((await send(OWNER, 'POST', `workspaces/${workspace}/transfer`, body)).status, 200);
    assert.deepEqual(await pendingOf(workspace), [asMember]);
    await passTime(asAdmin, 61);
    assertError(await resend(ADMIN, workspace, asAdmin), 409, 'INVITATION_REVOKED');
  });

  test('is replaced by the person who sends it again', async () => {
    const { workspace, OWNER, ADMIN } = await team();
    const guest = await person();
    const id = await invited(ADMIN, workspace, guest.client.email);
    await passTime(id, 61);
    assert.equal((await resend(OWNER, workspace, id)).status, 200);
    assert.equal((await removeMember(OWNER, workspace, ADMIN.id)).status, 200);
    assert.equal((await accept(guest, id)).status, 200);
  });

  test('is checked again when the invitation is accepted', async () => {
    const { workspace, ADMIN } = await team();
    const guest = await person();
    const id = await invited(ADMIN, workspace, guest.client.email);
    // Not through the API, which would revoke the invitation.
    await db.membership.update({
      where: { workspaceId_userId: { workspaceId: workspace, userId: ADMIN.id } },
      data: { role: 'VIEWER' },
    });
    assertError(await accept(guest, id), 409, 'INVITATION_REVOKED');
    assert.equal((await members(workspace)).length, 4);
  });
});

describe('a deleted workspace', () => {
  test('ends its invitations for good, also when it is restored', async () => {
    const { workspace, OWNER } = await team();
    const guests = await Promise.all([person(), person(), person()]);
    const ids: string[] = [];
    const tokens: string[] = [];
    for (const { client } of guests) {
      ids.push(await invited(OWNER, workspace, client.email));
      tokens.push(await latestToken(client.email));
    }
    const [pending = '', revoked = '', expired = ''] = ids;
    await revoke(OWNER, workspace, revoked);
    await passTime(expired, 7 * DAY);

    const confirm = { workspaceName: NAME, currentPassword: PASSWORD };
    const deleted = await send(OWNER, 'POST', `workspaces/${workspace}/delete`, confirm);
    assert.equal(deleted.status, 200);
    for (const [index, guest] of guests.entries()) {
      const [id = '', token = ''] = [ids[index], tokens[index]];
      assert.deepEqual((await received(guest)).json, []);
      assertError(await accept(guest, id, token), 404, 'INVITATION_NOT_FOUND');
      assertError(await decline(guest, id), 404, 'INVITATION_NOT_FOUND');
      // The same answer as for an invented token.
      assertError(
        await send(guest, 'POST', 'invitations/preview', { token }),
        400,
        'INVALID_TOKEN',
      );
    }
    assertError(await resend(OWNER, workspace, pending), 404, 'WORKSPACE_NOT_FOUND');
    const reasons = (await eventsOf(workspace))
      .filter(({ type }) => type === 'INVITATION_REVOKED')
      .map(({ targetId, metadata }) => [targetId, (metadata as { reason: string }).reason]);
    assert.deepEqual(Object.fromEntries(reasons), {
      [revoked]: 'REQUESTED',
      [pending]: 'WORKSPACE_DELETED',
      [expired]: 'WORKSPACE_DELETED',
    });
    assert.equal(reasons.length, 3);

    const path = `deleted-workspaces/${workspace}/restore`;
    assert.equal((await send(OWNER, 'POST', path, { currentPassword: PASSWORD })).status, 200);
    for (const [index, guest] of guests.entries()) {
      const [id = '', token = ''] = [ids[index], tokens[index]];
      assert.deepEqual((await received(guest)).json, []);
      assertError(await accept(guest, id, token), 409, 'INVITATION_REVOKED');
      assertError(await resend(OWNER, workspace, id), 409, 'INVITATION_REVOKED');
    }
    // The address is free for a new one.
    await passTime(pending, 61);
    await invited(OWNER, workspace, guests[0].client.email);
  });
});

test('old invitations are deleted, and their history stays', async () => {
  const { workspace, OWNER } = await team();
  const [old, recent] = [
    await invited(OWNER, workspace, address()),
    await invited(OWNER, workspace, address()),
  ];
  await passTime(old, 38 * DAY);
  await passTime(recent, 36 * DAY);
  await running.app.get(InvitationCleanupService).run();
  assert.deepEqual(
    (await listOf(OWNER, workspace)).items.map(({ id }) => id),
    [recent],
  );
  assert.ok((await eventsOf(workspace)).some(({ targetId }) => targetId === old));
});
