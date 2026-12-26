import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Controller, Get } from '@nestjs/common';
import { TestServer } from '@nodewatch/db/testing';
import { AppModule } from '../../src/app.module.js';
import { BackgroundTasksService } from '../../src/common/background/background-tasks.service.js';
import { DatabaseService } from '../../src/database/database.service.js';
import { RequireVerifiedEmail } from '../../src/modules/auth/guards/verified-email.guard.js';
import { EmailTokenService } from '../../src/modules/auth/services/email-token.service.js';
import { PasswordService } from '../../src/modules/auth/services/password.service.js';
import { Client, ORIGIN, PASSWORD } from '../client.js';
import { type ReceivedEmail, SmtpSink } from '../smtp-sink.js';
import { captureOutput, type RunningApp, startApp, testConfig } from '../support.js';

const APP_URL = 'https://nodewatch.example.test';
const NEW_PASSWORD = 'an entirely different passphrase';
const HOUR_MS = 60 * 60 * 1000;

/** An endpoint that exists only in this test. */
@Controller({ path: 'probe', version: '1' })
class ProbeController {
  @Get()
  @RequireVerifiedEmail()
  read() {
    return { ok: true };
  }
}

let server: TestServer;
let databaseUrl: string;
let running: RunningApp;
let mail: SmtpSink;
let db: DatabaseService['client'];

function config(env: Record<string, string> = {}) {
  return testConfig(
    {
      CORS_ORIGIN: ORIGIN,
      APP_URL,
      AUTH_REGISTER_LIMIT_PER_IP: '1000',
      AUTH_LOGIN_LIMIT_PER_IP: '1000',
      AUTH_LOGIN_LIMIT_PER_ACCOUNT: '1000',
      AUTH_EMAIL_LIMIT_PER_IP: '1000',
      AUTH_EMAIL_LIMIT_PER_ACCOUNT: '1000',
      AUTH_TOKEN_LIMIT_PER_IP: '1000',
      ...mail.env,
      ...env,
    },
    databaseUrl,
  );
}

before(async () => {
  server = await TestServer.start();
  databaseUrl = await server.createDatabase();
  mail = await SmtpSink.start();
  const settings = config();
  running = await startApp(settings, {
    module: class TestModule {},
    imports: [AppModule.register(settings)],
    controllers: [ProbeController],
  });
  Client.defaultUrl = `${running.baseUrl}/api/v1/auth`;
  db = running.app.get(DatabaseService).client;
});
beforeEach(() => {
  mail.reply = 'accept';
});
after(async () => {
  await running.app.close();
  await mail.stop();
  await server.stop();
});

function idle(app = running.app): Promise<void> {
  return app.get(BackgroundTasksService).idle();
}

function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function tokenIn(email: ReceivedEmail | undefined): string {
  const token = /\?token=([\w-]+)/.exec(email?.text ?? '')?.[1];
  assert.ok(token, 'the email contains a token');
  return token;
}

/** Waits for the pending messages and returns the newest one to the client. */
async function latest(client: Client): Promise<ReceivedEmail | undefined> {
  await idle();
  return mail.sentTo(client.email).at(-1);
}

async function registered(): Promise<{ client: Client; token: string }> {
  const client = new Client();
  assert.equal((await client.register()).status, 202);
  return { client, token: tokenIn(await latest(client)) };
}

async function signedIn(): Promise<Client> {
  const { client } = await registered();
  assert.equal((await client.login()).status, 200);
  return client;
}

/** Moves the tokens of the user two minutes into the past, which ends the cooldown. */
async function endCooldown(client: Client): Promise<void> {
  const data = { createdAt: new Date(Date.now() - 2 * 60 * 1000) };
  const where = { user: { email: client.email } };
  await db.emailVerificationToken.updateMany({ where, data });
  await db.passwordResetToken.updateMany({ where, data });
}

const verify = (client: Client, token: string) => client.send('POST', 'verify-email', { token });
const resend = (client: Client) =>
  client.send('POST', 'resend-verification', { email: client.email });
const forgot = (client: Client) => client.send('POST', 'forgot-password', { email: client.email });
const reset = (client: Client, token: string, newPassword = NEW_PASSWORD) =>
  client.send('POST', 'reset-password', { token, newPassword });
const change = (client: Client, currentPassword = PASSWORD, newPassword = NEW_PASSWORD) =>
  client.send('POST', 'change-password', { currentPassword, newPassword });

async function resetToken(client: Client): Promise<string> {
  assert.equal((await forgot(client)).status, 202);
  const email = await latest(client);
  assert.match(email?.subject ?? '', /Reset/);
  return tokenIn(email);
}

const findUser = (client: Client) =>
  db.user.findUniqueOrThrow({ where: { email: client.email }, include: { credential: true } });
const activeSessions = (client: Client) =>
  db.session.count({ where: { user: { email: client.email }, revokedAt: null } });

describe('email verification', () => {
  test('starts with an email at registration, and only the digest is stored', async () => {
    const { client, token } = await registered();
    const [email, ...others] = mail.sentTo(client.email);
    assert.equal(others.length, 0);
    assert.match(email?.subject ?? '', /Verify your email address/);
    assert.ok(email?.text.includes(`${APP_URL}/verify-email?token=${token}`));
    assert.ok(email?.html.includes(`${APP_URL}/verify-email?token=${token}`));
    assert.match(email?.text ?? '', /Hello Alex,[^]*24 hours/);
    assert.ok(Buffer.from(token, 'base64url').length >= 32);

    const stored = await db.emailVerificationToken.findMany({
      where: { user: { email: client.email } },
    });
    assert.equal(stored.length, 1);
    assert.equal(stored[0]?.tokenDigest, digest(token));
    assert.ok(!JSON.stringify(stored).includes(token));
    const lifetime = (stored[0]?.expiresAt.getTime() ?? 0) - (stored[0]?.createdAt.getTime() ?? 0);
    assert.equal(lifetime, 24 * HOUR_MS);
  });

  test('ignores the host that the request names', async () => {
    const client = new Client();
    await client.send(
      'POST',
      'register',
      { firstName: 'Alex', lastName: 'Morgan', email: client.email, password: PASSWORD },
      { 'X-Forwarded-Host': 'evil.example', Forwarded: 'host=evil.example' },
    );
    const email = await latest(client);
    assert.ok(email?.text.includes(`${APP_URL}/`));
    assert.ok(!`${email?.text}${email?.html}`.includes('evil.example'));
  });

  test('succeeds once and is not needed to sign in', async () => {
    const { client, token } = await registered();
    assert.equal((await client.login()).status, 200);
    assert.equal(await client.status(), 200);

    const { status, text } = await verify(client, token);
    assert.equal(status, 200);
    assert.ok(!text.includes(token));
    const { emailVerifiedAt } = await findUser(client);
    assert.ok(emailVerifiedAt);

    const again = await verify(client, token);
    assert.deepEqual([again.status, again.json['code']], [400, 'INVALID_TOKEN']);
    assert.deepEqual((await findUser(client)).emailVerifiedAt, emailVerifiedAt);
  });

  test('rejects unknown, expired and replaced tokens in the same way', async () => {
    const { client, token: replaced } = await registered();
    await endCooldown(client);
    await resend(client);
    const expired = tokenIn(await latest(client));
    assert.notEqual(expired, replaced);
    await db.emailVerificationToken.updateMany({
      where: { tokenDigest: digest(expired) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    for (const token of ['unknown', 'x'.repeat(43), replaced, expired]) {
      const { status, json } = await verify(client, token);
      assert.deepEqual([status, json['code']], [400, 'INVALID_TOKEN']);
    }
    for (const token of ['', 1, null, 'x'.repeat(129)]) {
      const { status, json } = await client.send('POST', 'verify-email', { token });
      assert.equal(status, 400);
      assert.notEqual(json['code'], 'INVALID_TOKEN');
    }
    assert.equal((await findUser(client)).emailVerifiedAt, null);
  });

  test('accepts one of several simultaneous requests', async () => {
    const { client, token } = await registered();
    const results = await Promise.all(Array.from({ length: 8 }, () => verify(client, token)));
    const statuses = results.map(({ status }) => status).sort();
    assert.deepEqual(statuses, [200, ...Array<number>(7).fill(400)]);
  });

  test('does not happen through GET', async () => {
    const { client, token } = await registered();
    assert.equal((await client.send('GET', `verify-email?token=${token}`)).status, 404);
    assert.equal((await findUser(client)).emailVerifiedAt, null);
  });

  test('can be requested by accounts that existed before', async () => {
    const client = new Client();
    await db.user.create({
      data: { email: client.email, firstName: 'Early', lastName: 'User' },
    });
    assert.equal((await resend(client)).status, 202);
    assert.equal((await verify(client, tokenIn(await latest(client)))).status, 200);
    assert.ok((await findUser(client)).emailVerifiedAt);
  });

  test('resending answers equally, respects the cooldown and skips verified users', async () => {
    const { client, token } = await registered();
    const { client: verified, token: used } = await registered();
    await verify(verified, used);
    await endCooldown(verified);
    const unknown = new Client();

    const answers = await Promise.all([client, verified, unknown].map(resend));
    assert.equal(new Set(answers.map(({ status, text }) => `${status} ${text}`)).size, 1);
    assert.equal(answers[0]?.status, 202);
    await idle();
    assert.equal(mail.sentTo(client.email).length, 1, 'cooldown');
    assert.equal(mail.sentTo(verified.email).length, 1);
    assert.equal(mail.sentTo(unknown.email).length, 0);

    await endCooldown(client);
    await Promise.all(Array.from({ length: 5 }, () => resend(client)));
    await idle();
    assert.equal(mail.sentTo(client.email).length, 2, 'one for simultaneous requests');
    assert.equal((await verify(client, token)).status, 400, 'replaced');
  });

  test('can be required by an endpoint and takes effect at once', async () => {
    const { client, token } = await registered();
    const probe = () => client.send('GET', '../probe');
    assert.equal((await probe()).status, 401);
    await client.login();
    const refused = await probe();
    assert.deepEqual([refused.status, refused.json['code']], [403, 'EMAIL_NOT_VERIFIED']);
    await verify(client, token);
    assert.equal((await probe()).status, 200, 'with the same access token');
  });
});

describe('password recovery', () => {
  test('answers equally for unknown accounts and changes nothing by itself', async () => {
    const client = await signedIn();
    const before = await findUser(client);
    const unknown = new Client();
    const first = await forgot(client);
    assert.equal(first.status, 202);
    assert.deepEqual(await forgot(unknown), first);
    assert.deepEqual(await forgot(client), first, 'cooldown');
    await idle();
    assert.equal(mail.sentTo(unknown.email).length, 0);
    assert.equal(mail.sentTo(client.email).length, 2, 'verification and one reset');
    assert.deepEqual(await findUser(client), before);
    assert.equal(await client.status(), 200);
  });

  test('replaces the password, ends all sessions and does not sign in', async () => {
    const client = await signedIn();
    const other = await client.signInElsewhere();
    const token = await resetToken(client);
    const email = await latest(client);
    assert.ok(email?.text.includes(`${APP_URL}/reset-password?token=${token}`));
    assert.match(email?.text ?? '', /30 minutes/);

    const visitor = new Client();
    const { status, json } = await reset(visitor, token);
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(json), ['message']);
    assert.equal(visitor.lastSetCookie, '');
    for (const session of [client, other]) {
      assert.equal(await session.status(), 401);
      assert.equal((await session.send('POST', 'refresh')).status, 401);
    }
    assert.equal(await activeSessions(client), 0);
    assert.equal((await client.login(PASSWORD)).status, 401);
    assert.equal((await client.login(NEW_PASSWORD)).status, 200);
    assert.match((await findUser(client)).credential?.passwordHash ?? '', /^\$argon2id\$/);

    const notice = await latest(client);
    assert.match(notice?.subject ?? '', /password was changed/);
    assert.ok(!notice?.text.includes('token='));
    assert.ok(!`${notice?.text}${notice?.html}`.includes(NEW_PASSWORD));
    assert.equal((await reset(client, token, 'yet another passphrase')).status, 400, 'used');
    assert.equal((await client.login(NEW_PASSWORD)).status, 200);
  });

  test('rejects expired and replaced tokens', async () => {
    const client = await signedIn();
    const replaced = await resetToken(client);
    await endCooldown(client);
    const expired = await resetToken(client);
    await db.passwordResetToken.updateMany({
      where: { tokenDigest: digest(expired) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    for (const token of [replaced, expired, 'unknown']) {
      const { status, json } = await reset(client, token);
      assert.deepEqual([status, json['code']], [400, 'INVALID_TOKEN']);
    }
    assert.equal(await client.status(), 200);
    assert.equal((await client.login(PASSWORD)).status, 200);
  });

  test('applies the password policy without using up the token', async () => {
    const client = await signedIn();
    const token = await resetToken(client);
    for (const password of ['x'.repeat(14), 'x'.repeat(129)]) {
      assert.equal((await reset(client, token, password)).status, 400);
    }
    assert.equal((await reset(client, token)).status, 200);
  });

  test('accepts one of several simultaneous requests', async () => {
    const client = await signedIn();
    const token = await resetToken(client);
    const passwords = Array.from({ length: 5 }, (_, index) => `passphrase number ${index}`);
    const results = await Promise.all(passwords.map((password) => reset(client, token, password)));
    const winners = passwords.filter((_, index) => results[index]?.status === 200);
    assert.equal(winners.length, 1);
    assert.equal((await client.login(winners[0])).status, 200);
  });

  test('keeps the purposes of tokens apart', async () => {
    const { client, token: verification } = await registered();
    const recovery = await resetToken(client);
    assert.equal((await reset(client, verification)).status, 400);
    assert.equal((await verify(client, recovery)).status, 400);
    assert.equal((await findUser(client)).emailVerifiedAt, null);
    assert.equal((await client.login()).status, 200);
    assert.equal((await verify(client, verification)).status, 200);
    assert.equal((await reset(client, recovery)).status, 200);
  });
});

describe('password change', () => {
  test('needs a session, the current password and a different new one', async () => {
    const client = await signedIn();
    const wrong = await change(client, 'not the current password');
    assert.deepEqual([wrong.status, wrong.json['code']], [400, 'INVALID_CURRENT_PASSWORD']);
    const same = await change(client, PASSWORD, PASSWORD);
    assert.deepEqual([same.status, same.json['code']], [400, 'PASSWORD_UNCHANGED']);
    assert.equal((await change(client, PASSWORD, 'short')).status, 400);
    assert.equal((await change(new Client())).status, 401);
    assert.equal(await client.status(), 200);
  });

  test('ends every session, removes the cookie and invalidates reset links', async () => {
    const client = await signedIn();
    const other = await client.signInElsewhere();
    const token = await resetToken(client);
    const { status, json } = await change(client);
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(json), ['message']);
    assert.match(client.lastSetCookie, /nodewatch_refresh=;/);
    assert.equal(await client.status(), 401);
    assert.equal(await other.status(), 401);
    assert.equal((await other.send('POST', 'refresh')).status, 401);
    assert.equal((await reset(client, token)).status, 400);
    assert.equal((await client.login(PASSWORD)).status, 401);
    assert.equal((await client.login(NEW_PASSWORD)).status, 200);
    assert.match((await latest(client))?.subject ?? '', /password was changed/);
  });

  test('defeats a sign-in whose old password was checked just before', async (t) => {
    const client = await signedIn();
    const passwords = running.app.get(PasswordService);
    const original = passwords.verify.bind(passwords);
    let isFirst = true;
    t.mock.method(passwords, 'verify', async (hash: string | undefined, password: string) => {
      const isSignIn = isFirst;
      isFirst = false;
      const isValid = await original(hash, password);
      // The change completes between the check and the creation of the session.
      if (isSignIn) assert.equal((await change(client)).status, 200);
      return isValid;
    });
    const { status, json } = await new Client(client.email).login(PASSWORD);
    assert.deepEqual([status, json['code']], [401, 'INVALID_CREDENTIALS']);
    assert.equal(await activeSessions(client), 0);
  });

  test('leaves no session behind when sign-ins and renewals run at the same time', async () => {
    for (let round = 0; round < 5; round++) {
      const client = await signedIn();
      const others = await Promise.all([client.signInElsewhere(), client.signInElsewhere()]);
      const [changed] = await Promise.all([
        change(client),
        ...others.map((other) => other.send('POST', 'refresh')),
        ...Array.from({ length: 4 }, () => new Client(client.email).login(PASSWORD)),
      ]);
      assert.equal(changed.status, 200);
      assert.equal(await activeSessions(client), 0);
    }
  });

  test('succeeds for one of several simultaneous requests', async () => {
    const client = await signedIn();
    const { accessToken } = client;
    const passwords = Array.from({ length: 4 }, (_, index) => `passphrase number ${index}`);
    const results = await Promise.all(
      passwords.map((password) => {
        const tab = new Client(client.email);
        tab.accessToken = accessToken;
        return change(tab, PASSWORD, password);
      }),
    );
    const winners = passwords.filter((_, index) => results[index]?.status === 200);
    assert.equal(winners.length, 1);
    assert.equal((await client.login(winners[0])).status, 200);
  });
});

test('a failing mail server affects neither responses nor accounts', async () => {
  mail.reply = 'permanent failure';
  const client = new Client();
  assert.equal((await client.register()).status, 202);
  await idle();
  assert.equal(mail.sentTo(client.email).length, 0);
  assert.equal((await client.login()).status, 200);
  assert.equal((await change(client)).status, 200);
  await idle();
  assert.equal((await client.login(NEW_PASSWORD)).status, 200);

  mail.reply = 'accept';
  await endCooldown(client);
  await resend(client);
  assert.equal((await verify(client, tokenIn(await latest(client)))).status, 200);
});

test('expired tokens are deleted and others are kept', async () => {
  const { client, token } = await registered();
  const { id: userId } = await findUser(client);
  const expiresAt = new Date(Date.now() - 1000);
  await db.emailVerificationToken.create({ data: { userId, tokenDigest: 'old-1', expiresAt } });
  await db.passwordResetToken.create({ data: { userId, tokenDigest: 'old-2', expiresAt } });
  assert.ok((await running.app.get(EmailTokenService).deleteExpired()) >= 2);
  assert.equal(await db.passwordResetToken.count({ where: { userId } }), 0);
  assert.equal((await verify(client, token)).status, 200);
});

test('requests for email are limited per account, whether or not it exists', async () => {
  const { app, baseUrl } = await startApp(config({ AUTH_EMAIL_LIMIT_PER_ACCOUNT: '2' }));
  try {
    const url = `${baseUrl}/api/v1/auth`;
    const known = new Client(undefined, url);
    await known.register();
    for (const client of [known, new Client(undefined, url)]) {
      const statuses: number[] = [];
      for (let i = 0; i < 3; i++) statuses.push((await forgot(client)).status);
      assert.deepEqual(statuses, [202, 202, 429]);
    }
  } finally {
    await app.close();
  }
});

test('attempts to use tokens and to guess the current password are limited', async () => {
  const limits = { AUTH_TOKEN_LIMIT_PER_IP: '2', AUTH_PASSWORD_CHANGE_LIMIT: '2' };
  const { app, baseUrl } = await startApp(config(limits));
  try {
    const client = new Client(undefined, `${baseUrl}/api/v1/auth`);
    await client.register();
    await client.login();
    const tokens: number[] = [];
    const guesses: number[] = [];
    for (let i = 0; i < 3; i++) {
      tokens.push((await verify(client, 'unknown')).status);
      guesses.push((await change(client, 'wrong guess')).status);
    }
    assert.deepEqual(tokens, [400, 400, 429]);
    assert.deepEqual(guesses, [400, 400, 429]);
  } finally {
    await app.close();
  }
});

test('no token, password or address reaches the logs', async (t) => {
  const { app, baseUrl } = await startApp(config({ LOG_LEVEL: 'verbose' }));
  const lines = captureOutput(t);
  try {
    const client = new Client(undefined, `${baseUrl}/api/v1/auth`);
    await client.register();
    await idle(app);
    const verification = tokenIn(mail.sentTo(client.email).at(-1));
    await verify(client, verification);
    await forgot(client);
    await idle(app);
    const recovery = tokenIn(mail.sentTo(client.email).at(-1));
    await reset(client, recovery);
    await idle(app);
    await client.login(NEW_PASSWORD);
    mail.reply = 'permanent failure';
    await change(client, NEW_PASSWORD, PASSWORD);
    await idle(app);

    const output = lines.join('');
    assert.match(output, /Email sent/);
    assert.match(output, /Email could not be delivered/);
    assert.match(output, /"responseCode":550/);
    const tokens = [verification, recovery];
    for (const secret of [...tokens, ...tokens.map(digest), PASSWORD, NEW_PASSWORD, client.email]) {
      assert.ok(!output.includes(secret));
    }
  } finally {
    await app.close();
  }
});
