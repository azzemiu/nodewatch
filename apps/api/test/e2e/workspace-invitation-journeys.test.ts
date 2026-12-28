import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { BackgroundTasksService } from '../../src/common/background/background-tasks.service.js';
import { WorkspaceEventsService } from '../../src/modules/workspaces/workspace-events.service.js';
import { Client, PASSWORD } from '../client.js';
import { captureOutput, startApp } from '../support.js';
import {
  accept,
  config,
  db,
  decline,
  eventsOf,
  invitationEmails,
  invite,
  invited,
  join,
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
  untilBlocked,
  workspaceOf,
} from '../workspace-fixtures.js';

const NAME = 'Engineering';
const address = () => `invited-${randomUUID()}@example.test`;
const roleIn = async (workspace: string, { id }: Person) =>
  (await members(workspace)).find(({ userId }) => userId === id)?.role;
const typesOf = async (workspace: string) =>
  (await eventsOf(workspace)).map(({ type }) => type).sort();
const removeMember = (actor: Person, workspace: string, { id }: Person) =>
  send(actor, 'DELETE', `workspaces/${workspace}/members/${id}`);

before(() => startFixtures());
after(stopFixtures);

describe('journeys through the API and the mail server', () => {
  test('A: a verified user follows the link and joins', async () => {
    const [owner, guest] = [await person(), await person()];
    const workspace = await workspaceOf(owner, NAME);
    const id = await invited(owner, workspace, guest.client.email);

    const [email, ...others] = await invitationEmails(guest.client.email);
    assert.ok(email && others.length === 0);
    const token = await latestToken(guest.client.email);
    const link = `http://localhost:5173/invite?token=${token}`;
    for (const version of [email.html, email.text]) {
      assert.ok(version.includes(link));
      assert.ok(version.includes('Alex Morgan invited you') && version.includes(`“${NAME}”`));
    }

    // Opening the link shows the invitation without signing in, and changes nothing.
    const preview = await new Client().send('POST', '../invitations/preview', { token });
    assert.equal(preview.status, 200);
    const stored = await db.workspaceInvitation.findFirstOrThrow({ where: { id } });
    assert.deepEqual(preview.json, {
      id,
      workspaceName: NAME,
      role: 'MEMBER',
      invitedBy: { firstName: 'Alex', lastName: 'Morgan' },
      expiresAt: stored.expiresAt.toISOString(),
      email: guest.client.email,
    });
    assert.equal(stored.delivery, 'SENT');
    assert.notEqual(stored.tokenDigest, token);
    assert.equal((await members(workspace)).length, 1);

    const { status, json } = await accept(guest, id, token);
    assert.equal(status, 200);
    assert.equal(json['role'], 'MEMBER');
    assert.equal(await roleIn(workspace, guest), 'MEMBER');
    const accepted = await db.workspaceInvitation.findFirstOrThrow({ where: { id } });
    assert.ok(accepted.acceptedAt);

    const events = (await eventsOf(workspace)).slice(1);
    assert.deepEqual(
      events
        .map(({ type, actorId, targetType, targetId, metadata }) => ({
          type,
          actorId,
          targetType,
          targetId,
          metadata,
        }))
        .sort((a, b) => a.type.localeCompare(b.type)),
      [
        {
          type: 'INVITATION_ACCEPTED',
          actorId: guest.id,
          targetType: 'INVITATION',
          targetId: id,
          metadata: { role: 'MEMBER' },
        },
        {
          type: 'INVITATION_CREATED',
          actorId: owner.id,
          targetType: 'INVITATION',
          targetId: id,
          metadata: { role: 'MEMBER' },
        },
        {
          type: 'MEMBER_JOINED',
          actorId: guest.id,
          targetType: 'MEMBER',
          targetId: guest.id,
          metadata: { role: 'MEMBER', invitationId: id },
        },
      ],
    );
  });

  test('B and C: a new person registers, verifies and accepts without the link', async () => {
    const owner = await person();
    const workspace = await workspaceOf(owner, NAME);
    const client = new Client();
    const id = await invited(owner, workspace, client.email, 'ADMIN');
    await latestToken(client.email);

    assert.equal((await client.register()).status, 202);
    assert.equal((await client.login()).status, 200);
    const user = await db.user.findUniqueOrThrow({ where: { email: client.email } });
    const guest: Person = { id: user.id, client };
    assert.equal((await received(guest)).json['code'], 'EMAIL_NOT_VERIFIED');

    await running.app.get(BackgroundTasksService).idle();
    const verification = mail
      .sentTo(client.email)
      .find(({ subject }) => subject.includes('Verify'));
    const token = /verify-email\?token=([\w-]+)/.exec(verification?.text ?? '')?.[1];
    assert.equal((await client.send('POST', 'verify-email', { token })).status, 200);

    const found = (await received(guest)).json as unknown as Record<string, unknown>[];
    assert.equal(found.length, 1);
    assert.deepEqual(Object.keys(found[0] ?? {}).sort(), [
      'confirmationRequired',
      'expiresAt',
      'id',
      'invitedBy',
      'role',
      'workspaceName',
    ]);
    assert.equal(found[0]?.['id'], id);
    // The verification is newer than the invitation, so even an admin needs nothing else.
    assert.equal(found[0]['confirmationRequired'], false);
    assert.equal((await accept(guest, id)).status, 200);
    assert.deepEqual((await received(guest)).json, []);
    assert.deepEqual(
      (await list(guest)).map((item) => [item['id'], item['role']]),
      [[workspace, 'ADMIN']],
    );
  });

  test('D, E and F: the owner invites an admin, who invites a member but no admin', async () => {
    const [owner, admin, member] = [await person(), await person(), await person()];
    const workspace = await workspaceOf(owner, NAME);
    const id = await invited(owner, workspace, admin.client.email, 'ADMIN');
    assert.equal((await accept(admin, id)).json['code'], 'EMAIL_CONFIRMATION_REQUIRED');
    assert.equal((await accept(admin, id, await latestToken(admin.client.email))).status, 200);
    assert.equal(
      (await accept(member, await invited(admin, workspace, member.client.email))).status,
      200,
    );
    const refused = await invite(admin, workspace, address(), 'ADMIN');
    assert.deepEqual([refused.status, refused.json['code']], [403, 'PERMISSION_DENIED']);
    assert.deepEqual((await members(workspace)).map(({ role }) => role).sort(), [
      'ADMIN',
      'MEMBER',
      'OWNER',
    ]);
  });

  test('G, H and I: revoked, old and foreign links give no access', async () => {
    const [owner, guest, stranger] = [await person(), await person(), await person()];
    const workspace = await workspaceOf(owner, NAME);
    const { email } = guest.client;
    const id = await invited(owner, workspace, email);
    const first = await latestToken(email);
    await passTime(id, 61);
    assert.equal((await resend(owner, workspace, id)).status, 200);
    const second = await latestToken(email);
    assert.equal((await invitationEmails(email)).length, 2);
    assert.equal((await accept(guest, id, first)).json['code'], 'INVALID_TOKEN');
    assert.equal((await accept(stranger, id, second)).json['code'], 'WRONG_ACCOUNT');
    assert.equal((await revoke(owner, workspace, id)).status, 204);
    assert.equal((await accept(guest, id, second)).json['code'], 'INVITATION_REVOKED');
    assert.equal((await accept(guest, id)).json['code'], 'INVITATION_REVOKED');
    assert.equal((await members(workspace)).length, 1);
    assert.deepEqual(await typesOf(workspace), [
      'INVITATION_CREATED',
      'INVITATION_RESENT',
      'INVITATION_REVOKED',
      'WORKSPACE_CREATED',
    ]);
  });
});

describe('simultaneous requests', () => {
  const ROUNDS = 8;

  async function prepare() {
    const [owner, guest] = await Promise.all([person(), person()]);
    const workspace = await workspaceOf(owner, NAME);
    const id = await invited(owner, workspace, guest.client.email);
    const token = await latestToken(guest.client.email);
    await passTime(id, 61);
    return { owner, guest, workspace, id, token };
  }

  /** Every membership must be explained by exactly one event, and the invitation must agree. */
  async function assertConsistent({
    workspace,
    guest,
    id,
  }: Awaited<ReturnType<typeof prepare>>): Promise<boolean> {
    const types = await typesOf(workspace);
    const count = (type: string) => types.filter((other) => other === type).length;
    const isMember = (await roleIn(workspace, guest)) !== undefined;
    const { acceptedAt } = await db.workspaceInvitation.findFirstOrThrow({ where: { id } });
    assert.equal(isMember, acceptedAt !== null);
    for (const type of ['MEMBER_JOINED', 'INVITATION_ACCEPTED']) {
      assert.equal(count(type), isMember ? 1 : 0, type);
    }
    return isMember;
  }

  /** Sends the requests in order while the workspace is locked, so that all of them wait. */
  async function queue(workspace: string, requests: (() => ReturnType<typeof send>)[]) {
    const pending: ReturnType<typeof send>[] = [];
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Workspace" WHERE id = ${workspace}::uuid FOR UPDATE`;
        for (const request of requests) {
          pending.push(request());
          await untilBlocked(pending.length);
        }
      },
      { timeout: 10_000 },
    );
    return (await Promise.all(pending)).map(({ status, json }) => json['code'] ?? status);
  }

  test('J: accepting several times creates one membership', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const all = await prepare();
      const { guest, id, token } = all;
      const answers = await Promise.all([
        accept(guest, id),
        accept(guest, id, token),
        accept(guest, id),
      ]);
      assert.deepEqual(
        answers.map(({ status }) => status),
        [200, 200, 200],
      );
      assert.equal(await assertConsistent(all), true);
      assert.equal((await members(all.workspace)).length, 2);
    }
  });

  test('to revoke and to accept have one winner', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const all = await prepare();
      const [revoked, accepted] = await Promise.all([
        revoke(all.owner, all.workspace, all.id),
        accept(all.guest, all.id),
      ]);
      const isMember = await assertConsistent(all);
      if (isMember) {
        assert.equal(accepted.status, 200);
        assert.equal(revoked.json['code'], 'INVITATION_ACCEPTED');
      } else {
        assert.equal(revoked.status, 204);
        assert.equal(accepted.json['code'], 'INVITATION_REVOKED');
      }
    }
  });

  test('to accept follow the order in which they got the lock', async () => {
    const cases: [
      string,
      (all: Awaited<ReturnType<typeof prepare>>) => (() => ReturnType<typeof send>)[],
      unknown[],
    ][] = [
      [
        'revoke first',
        ({ owner, guest, workspace, id }) => [
          () => revoke(owner, workspace, id),
          () => accept(guest, id),
        ],
        [204, 'INVITATION_REVOKED'],
      ],
      [
        'accept first',
        ({ owner, guest, workspace, id }) => [
          () => accept(guest, id),
          () => revoke(owner, workspace, id),
        ],
        [200, 'INVITATION_ACCEPTED'],
      ],
      [
        'resend first, then the old link',
        ({ owner, guest, workspace, id, token }) => [
          () => resend(owner, workspace, id),
          () => accept(guest, id, token),
        ],
        [200, 'INVALID_TOKEN'],
      ],
      [
        'accept with the link first, then resend',
        ({ owner, guest, workspace, id, token }) => [
          () => accept(guest, id, token),
          () => resend(owner, workspace, id),
        ],
        [200, 'INVITATION_ACCEPTED'],
      ],
      [
        'decline first',
        ({ guest, id }) => [() => decline(guest, id), () => accept(guest, id)],
        [204, 'INVITATION_DECLINED'],
      ],
      [
        'workspace deleted first',
        ({ owner, guest, workspace, id }) => [
          () =>
            send(owner, 'POST', `workspaces/${workspace}/delete`, {
              workspaceName: NAME,
              currentPassword: PASSWORD,
            }),
          () => accept(guest, id),
        ],
        [200, 'INVITATION_NOT_FOUND'],
      ],
    ];
    for (const [name, requests, expected] of cases) {
      const all = await prepare();
      const results = await queue(all.workspace, requests(all));
      assert.deepEqual(results, expected, name);
      await assertConsistent(all);
    }
  });

  test('to accept fail when the inviter lost the role first', async () => {
    const all = await prepare();
    const { owner, workspace } = all;
    const [admin, second] = [await person(), await person()];
    await join(workspace, admin, 'ADMIN');
    const id = await invited(admin, workspace, second.client.email);
    const results = await queue(workspace, [
      () => removeMember(owner, workspace, admin),
      () => accept(second, id),
    ]);
    assert.deepEqual(results, [200, 'INVITATION_REVOKED']);
    assert.equal(await roleIn(workspace, second), undefined);
  });

  test('of an admin to invite fail when they were removed first', async () => {
    const { owner, workspace } = await prepare();
    const admin = await person();
    await join(workspace, admin, 'ADMIN');
    const email = address();
    const results = await queue(workspace, [
      () => removeMember(owner, workspace, admin),
      () => invite(admin, workspace, email),
    ]);
    assert.deepEqual(results, [200, 'WORKSPACE_NOT_FOUND']);
    assert.equal((await invitationEmails(email)).length, 0);
  });
});

test('a change without its event is rolled back, and nothing is sent', async (t) => {
  const [owner, guest] = [await person(), await person()];
  const workspace = await workspaceOf(owner, NAME);
  const id = await invited(owner, workspace, guest.client.email);
  await latestToken(guest.client.email);
  await passTime(id, 61);
  const before = await db.workspaceInvitation.findFirstOrThrow({ where: { id } });
  const events = running.app.get(WorkspaceEventsService);
  const record = events.record.bind(events);
  let failing = '';
  // An acceptance fails after the membership was written.
  t.mock.method(events, 'record', (...[event, tx]: Parameters<typeof record>) =>
    [event].flat().some(({ type }) => type === failing)
      ? tx.$executeRaw`SELECT 1 / 0`
      : record(event, tx),
  );
  const other = address();
  for (const [type, act] of [
    ['INVITATION_CREATED', () => invite(owner, workspace, other)],
    ['INVITATION_RESENT', () => resend(owner, workspace, id)],
    ['INVITATION_REVOKED', () => revoke(owner, workspace, id)],
    ['MEMBER_JOINED', () => accept(guest, id)],
    ['INVITATION_DECLINED', () => decline(guest, id)],
  ] as const) {
    failing = type;
    const { status, text } = await act();
    assert.equal(status, 500, type);
    assert.doesNotMatch(text, /division|SELECT|prisma/i);
  }
  t.mock.restoreAll();
  assert.deepEqual(await db.workspaceInvitation.findFirstOrThrow({ where: { id } }), before);
  assert.equal((await members(workspace)).length, 1);
  assert.deepEqual(await typesOf(workspace), ['INVITATION_CREATED', 'WORKSPACE_CREATED']);
  assert.equal((await invitationEmails(other)).length, 0);
  assert.equal((await invitationEmails(guest.client.email)).length, 1);
});

test('a refused email does not lose the invitation, and it can be sent again', async () => {
  const [owner, guest] = [await person(), await person()];
  const workspace = await workspaceOf(owner, NAME);
  await running.app.get(BackgroundTasksService).idle();
  const deliveryOf = async (id: string) => {
    await running.app.get(BackgroundTasksService).idle();
    const { json } = await send(owner, 'GET', `workspaces/${workspace}/invitations`);
    return (json['items'] as Record<string, unknown>[]).find((item) => item['id'] === id)?.[
      'delivery'
    ];
  };
  mail.reply = 'permanent failure';
  let id: string;
  try {
    // The response does not wait for the mail server and claims nothing.
    const { status, json } = await invite(owner, workspace, guest.client.email);
    assert.equal(status, 201);
    assert.equal(json['delivery'], 'PENDING');
    id = json['id'] as string;
    assert.equal(await deliveryOf(id), 'FAILED');
  } finally {
    mail.reply = 'accept';
  }
  assert.equal((await received(guest)).status, 200);
  await passTime(id, 61);
  assert.equal((await resend(owner, workspace, id)).json['delivery'], 'PENDING');
  assert.equal(await deliveryOf(id), 'SENT');
  assert.equal((await accept(guest, id, await latestToken(guest.client.email))).status, 200);
});

test('tokens and addresses reach neither the logs, the history nor responses', async (t) => {
  const { app, baseUrl } = await startApp(config({ LOG_LEVEL: 'verbose' }));
  const lines = captureOutput(t);
  try {
    const url = `${baseUrl}/api/v1/auth`;
    const [owner, guest] = [await person({ url }), await person({ url })];
    const workspace = await workspaceOf(owner, NAME);
    const { email } = guest.client;
    const id = await invited(owner, workspace, email);
    const first = /\/invite\?token=([\w-]+)/.exec(
      (await invitationEmails(email, app)).at(-1)?.text ?? '',
    )?.[1];
    assert.ok(first);
    await passTime(id, 61);
    const responses = [
      await resend(owner, workspace, id),
      await send(owner, 'GET', `workspaces/${workspace}/invitations`),
      await send(guest, 'POST', 'invitations/preview', { token: first }),
      await received(guest),
      await accept(guest, id, first),
    ];
    mail.reply = 'permanent failure';
    const failed = address();
    await invited(owner, workspace, failed);
    await app.get(BackgroundTasksService).idle();
    mail.reply = 'accept';
    responses.push(await accept(guest, id), await open(guest, workspace));

    const { tokenDigest } = await db.workspaceInvitation.findFirstOrThrow({ where: { id } });
    const output = lines.join('');
    assert.match(output, /Invitation accepted/);
    assert.match(output, /Invitation not delivered/);
    const history = JSON.stringify(await eventsOf(workspace));
    const answers = responses.map(({ text }) => text).join('');
    for (const secret of [first, tokenDigest]) {
      for (const place of [output, history, answers]) assert.ok(!place.includes(secret));
    }
    for (const personal of [email, failed, NAME]) assert.ok(!output.includes(personal));
    for (const personal of [email, failed]) assert.ok(!history.includes(personal));
  } finally {
    mail.reply = 'accept';
    await app.close();
  }
});
