import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { type AddressInfo, createServer } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { BackgroundTasksService } from '../../src/common/background/background-tasks.service.js';
import { InvitationDeliveryService } from '../../src/modules/workspaces/invitations/invitation-delivery.service.js';
import { ORIGIN, PASSWORD } from '../client.js';
import { spawnApi, startApp } from '../support.js';
import {
  accept,
  config,
  databaseUrl,
  db,
  eventsOf,
  invitationEmails,
  invite,
  invited,
  latestToken,
  mail,
  type Person,
  person,
  resend,
  revoke,
  running,
  send,
  startFixtures,
  stopFixtures,
  untilBlocked,
  workspaceOf,
} from '../workspace-fixtures.js';

const MINUTE = 60;
const address = () => `invited-${randomUUID()}@example.test`;
const recover = (app = running.app) => app.get(InvitationDeliveryService).recover();
const find = (id: string) => db.workspaceInvitation.findFirstOrThrow({ where: { id } });
const deliveryOf = async (id: string) => (await find(id)).delivery;

/** As if the process had left the email behind so long ago. */
const age = (id: string, seconds: number) => db.$executeRaw`
  UPDATE "WorkspaceInvitation" SET
    "deliveryChangedAt" = now() - make_interval(secs => ${seconds}::int),
    "lastSentAt" = now() - make_interval(secs => ${seconds}::int)
  WHERE id = ${id}::uuid`;

let owner: Person;
let workspace: string;

before(async () => {
  await startFixtures([], { INVITATION_LIMIT_PER_USER: '1000' });
});
after(stopFixtures);
beforeEach(async () => {
  await running.app.get(BackgroundTasksService).idle();
  mail.reply = 'accept';
  owner = await person();
  workspace = await workspaceOf(owner);
});

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}

/** Makes every process stop before it claims an email, until the returned function is called. */
async function holdClaims(): Promise<() => Promise<void>> {
  await db.$executeRaw`
    CREATE OR REPLACE FUNCTION test_hold() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_advisory_xact_lock_shared(42); RETURN NEW; END $$`;
  await db.$executeRaw`
    CREATE TRIGGER test_hold BEFORE UPDATE ON "WorkspaceInvitation"
    FOR EACH ROW WHEN (NEW.delivery = 'SENDING') EXECUTE FUNCTION test_hold()`;
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let ready = () => {};
  const isReady = new Promise<void>((resolve) => (ready = resolve));
  const holding = db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(42)`;
      ready();
      await released;
    },
    { timeout: 30_000 },
  );
  await isReady;
  return async () => {
    release();
    await holding;
    await db.$executeRaw`DROP TRIGGER test_hold ON "WorkspaceInvitation"`;
  };
}

describe('the API is killed', () => {
  /** Invites through a process of its own. Kill it at the wanted moment. */
  async function inviteElsewhere(email: string) {
    const port = String(await freePort());
    const { child, exited, output } = spawnApi({
      NODE_ENV: 'test',
      NODEWATCH_DATABASE_URL: databaseUrl,
      API_PORT: port,
      CORS_ORIGIN: ORIGIN,
      ...mail.env,
    });
    try {
      const deadline = Date.now() + 15_000;
      while (!output().includes('API started')) {
        assert.ok(Date.now() < deadline, output());
        await delay(50);
      }
      const response = await fetch(
        `http://127.0.0.1:${port}/api/v1/workspaces/${workspace}/invitations`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${owner.client.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email, role: 'MEMBER' }),
        },
      );
      const json = (await response.json()) as { id: string };
      assert.equal(response.status, 201, JSON.stringify(json));
      return {
        id: json.id,
        kill: async () => {
          child.kill('SIGKILL');
          await exited;
        },
      };
    } catch (error) {
      child.kill('SIGKILL');
      throw error;
    }
  }

  test('before it contacts the mail server: another process sends the email once', async () => {
    const guest = await person();
    const resume = await holdClaims();
    let id: string;
    try {
      const elsewhere = await inviteElsewhere(guest.client.email);
      id = elsewhere.id;
      await untilBlocked(1);
      await elsewhere.kill();
      // PostgreSQL notices the lost client only after the lock.
      await db.$executeRaw`
        SELECT pg_terminate_backend(pid) FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    } finally {
      await resume();
    }
    assert.equal(await deliveryOf(id), 'PENDING');
    // It could still be alive.
    await recover();
    assert.equal(await deliveryOf(id), 'PENDING');

    await age(id, 3 * MINUTE);
    const second = await startApp(config());
    try {
      await Promise.all([recover(), recover(), recover(second.app)]);
    } finally {
      await second.app.close();
    }
    assert.equal(await deliveryOf(id), 'SENT');
    assert.equal((await invitationEmails(guest.client.email)).length, 1);
    const token = await latestToken(guest.client.email);
    assert.equal((await accept(guest, id, token)).status, 200);
    // The recovery is no action of a person.
    assert.deepEqual(
      (await eventsOf(workspace)).map(({ type }) => type).filter((type) => /SENT/.test(type)),
      [],
    );
  });

  test('while the mail server works: nothing is repeated, and a person decides', async () => {
    const guest = await person();
    mail.reply = 'silence';
    const { id, kill } = await inviteElsewhere(guest.client.email);
    while (mail.sentTo(guest.client.email).every(({ subject }) => !/workspace/.test(subject))) {
      await delay(20);
    }
    await kill();
    mail.reply = 'accept';
    assert.equal(await deliveryOf(id), 'SENDING');
    await age(id, 5 * MINUTE);
    await recover();
    assert.equal(await deliveryOf(id), 'SENDING', 'it could still be alive');

    await age(id, 11 * MINUTE);
    await recover();
    await recover();
    assert.equal(await deliveryOf(id), 'UNKNOWN');
    assert.equal((await invitationEmails(guest.client.email)).length, 1);

    // The email has arrived in this case, so its link must still work.
    const token = await latestToken(guest.client.email);
    const preview = await send(guest, 'POST', 'invitations/preview', { token });
    assert.equal(preview.status, 200);
    assert.equal((await resend(owner, workspace, id)).status, 200);
    assert.equal((await invitationEmails(guest.client.email)).length, 2);
    assert.equal(await deliveryOf(id), 'SENT');
    assert.equal((await accept(guest, id, token)).json['code'], 'INVALID_TOKEN');
    assert.equal((await accept(guest, id, await latestToken(guest.client.email))).status, 200);
  });
});

test('an answer that gets lost is unknown and not repeated', async () => {
  mail.reply = 'disconnect';
  const email = address();
  const id = await invited(owner, workspace, email);
  assert.equal((await invitationEmails(email)).length, 1);
  assert.equal(await deliveryOf(id), 'UNKNOWN');
  await age(id, 11 * MINUTE);
  await recover();
  assert.equal((await invitationEmails(email)).length, 1);
});

test('after an outage of the mail server, everything is sent once', async () => {
  const outage = await startApp(config({ MAIL_PORT: '1' }));
  try {
    const url = `${outage.baseUrl}/api/v1/auth`;
    const admin = await person({ url });
    const own = await workspaceOf(admin);
    const emails = [address(), address(), address(), address()];
    const ids = await Promise.all(emails.map((email) => invited(admin, own, email)));
    const background = outage.app.get(BackgroundTasksService);
    await background.idle();
    for (const id of ids) assert.equal(await deliveryOf(id), 'PENDING');

    // One of them is not wanted any more, and one is too old to come as a surprise.
    const [first = '', second = '', revoked = '', old = ''] = ids;
    assert.equal((await revoke(admin, own, revoked)).status, 204);
    for (const id of [first, second, revoked]) await age(id, 5 * MINUTE);
    await age(old, 61 * MINUTE);
    await recover();
    await recover();
    assert.deepEqual(await Promise.all(ids.map(deliveryOf)), ['SENT', 'SENT', 'FAILED', 'FAILED']);
    for (const [index, email] of emails.entries()) {
      assert.equal((await invitationEmails(email)).length, index < 2 ? 1 : 0, String(index));
    }
  } finally {
    await outage.app.close();
  }
});

test('invitations of a deleted workspace and replaced emails are never sent', async (t) => {
  // All of this happens before the first email is claimed.
  const background = running.app.get(BackgroundTasksService);
  const waiting: Parameters<typeof background.run>[] = [];
  const held = t.mock.method(background, 'run', (...task: (typeof waiting)[number]) => {
    waiting.push(task);
  });
  const [email, other] = [address(), address()];
  const ended = await invited(owner, workspace, email);
  const elsewhere = await workspaceOf(owner, 'Operations');
  const replaced = await invited(owner, elsewhere, other);
  await age(replaced, 2 * MINUTE);
  assert.equal((await resend(owner, elsewhere, replaced)).status, 200);
  const confirm = { workspaceName: 'Engineering', currentPassword: PASSWORD };
  const deleted = await send(owner, 'POST', `workspaces/${workspace}/delete`, confirm);
  assert.equal(deleted.status, 200);
  const { tokenDigest } = await find(replaced);
  held.mock.restore();
  assert.equal(waiting.length, 3);
  // One after another, so that the outdated email always comes first.
  for (const task of waiting) {
    background.run(...task);
    await background.idle();
  }

  assert.equal((await invitationEmails(email)).length, 0);
  assert.equal((await invitationEmails(other)).length, 1, 'only the newer one');
  const token = await latestToken(other);
  assert.equal((await send(owner, 'POST', 'invitations/preview', { token })).status, 200);
  assert.equal((await find(replaced)).tokenDigest, tokenDigest, 'the newer link was sent');
  await age(ended, 3 * MINUTE);
  await recover();
  assert.equal((await invitationEmails(email)).length, 0);
  assert.equal(await deliveryOf(ended), 'FAILED');
});

test('simultaneous invitations from many workspaces respect the common limit', async () => {
  const LIMIT = 3;
  const limited = await startApp(config({ INVITATION_RECIPIENT_LIMIT: String(LIMIT) }));
  try {
    const url = `${limited.baseUrl}/api/v1/auth`;
    const inviters = await Promise.all(Array.from({ length: 10 }, () => person({ url })));
    const workspaces = await Promise.all(inviters.map((inviter) => workspaceOf(inviter)));
    const email = address();
    const answers = await Promise.all(
      inviters.map((inviter, index) => invite(inviter, workspaces[index] ?? '', email)),
    );
    assert.equal(answers.filter(({ status }) => status === 201).length, LIMIT);
    const refused = answers.filter(({ status }) => status !== 201);
    assert.deepEqual(new Set(refused.map(({ json }) => json['code'])), new Set(['RATE_LIMITED']));
    // Nothing in the answer differs from an ordinary limit.
    for (const { json } of refused) {
      assert.equal(json['message'], 'Too many attempts. Try again later');
    }
  } finally {
    await limited.app.close();
  }
});
