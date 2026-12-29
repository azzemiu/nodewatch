import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { JwtService } from '@nestjs/jwt';
import { TestServer } from '@nodewatch/db/testing';
import { DatabaseService } from '../../src/database/database.service.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { PasswordService } from '../../src/modules/auth/services/password.service.js';
import { SessionService } from '../../src/modules/auth/services/session.service.js';
import { Client, ORIGIN, PASSWORD } from '../client.js';
import { SmtpSink } from '../smtp-sink.js';
import {
  captureOutput,
  type RunningApp,
  startApp,
  TEST_JWT_SECRET,
  testConfig,
} from '../support.js';

const DAY_MS = 24 * 60 * 60 * 1000;

let server: TestServer;
let databaseUrl: string;
let running: RunningApp;
let mail: SmtpSink;
let db: DatabaseService['client'];

function config(env: Record<string, string> = {}) {
  return testConfig(
    {
      CORS_ORIGIN: ORIGIN,
      AUTH_REGISTER_LIMIT_PER_IP: '1000',
      AUTH_LOGIN_LIMIT_PER_IP: '1000',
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
  running = await startApp(config());
  Client.defaultUrl = `${running.baseUrl}/api/v1/auth`;
  db = running.app.get(DatabaseService).client;
});
after(async () => {
  await running.app.close();
  await mail.stop();
  await server.stop();
});

async function signedIn(): Promise<Client> {
  const client = new Client();
  assert.equal((await client.register()).status, 202);
  assert.equal((await client.login()).status, 200);
  return client;
}

describe('registration', () => {
  test('creates an unverified account and stores only an Argon2id hash', async () => {
    const id = randomUUID();
    const client = new Client(`  Alex-${id}@Example.TEST `);
    const { status, json, text } = await client.register({ firstName: ' Alex ' });
    assert.equal(status, 202);
    assert.deepEqual(Object.keys(json), ['message']);
    assert.doesNotMatch(text, /argon2|alex/i);
    assert.equal(client.lastSetCookie, '', 'registration does not sign in');

    const user = await db.user.findUniqueOrThrow({
      where: { email: `alex-${id}@example.test` },
      include: { credential: true, memberships: true },
    });
    assert.equal(user.firstName, 'Alex');
    assert.equal(user.emailVerifiedAt, null);
    assert.match(user.credential?.passwordHash ?? '', /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    assert.deepEqual(user.memberships, []);
  });

  test('keeps the password exactly as sent', async () => {
    const client = new Client();
    await client.register();
    assert.equal((await client.login(PASSWORD.trim())).status, 401);
    assert.equal((await client.login(PASSWORD)).status, 200);

    const long = new Client();
    assert.equal((await long.register({ password: 'x'.repeat(128) })).status, 202);
    assert.equal((await long.login('x'.repeat(127))).status, 401);
    assert.equal((await long.login('x'.repeat(128))).status, 200);
  });

  test('does not reveal or change an account that exists, regardless of case', async () => {
    const client = new Client();
    const first = await client.register();
    const where = { email: client.email };
    const stored = await db.user.findUniqueOrThrow({ where, include: { credential: true } });
    for (const email of [client.email, ` ${client.email.toUpperCase()}`]) {
      const change = { email, firstName: 'Other', password: 'another long passphrase' };
      assert.deepEqual(await client.register(change), first);
    }
    const after = await db.user.findUniqueOrThrow({ where, include: { credential: true } });
    assert.deepEqual(after, stored);
    assert.equal((await client.login()).status, 200);
  });

  test('creates one account when requests arrive at the same time', async () => {
    const client = new Client();
    const results = await Promise.all(Array.from({ length: 6 }, () => client.register()));
    assert.deepEqual(new Set(results.map(({ status }) => status)), new Set([202]));
    assert.equal(await db.user.count({ where: { email: client.email } }), 1);
  });
});

describe('sign-in', () => {
  test('returns an access token and sets the refresh token as a protected cookie', async () => {
    const client = new Client();
    await client.register();
    const user = await db.user.findUniqueOrThrow({ where: { email: client.email } });
    const { status, json, text } = await client.login();
    assert.equal(status, 200);
    const { accessToken, ...rest } = json;
    assert.deepEqual(rest, {
      tokenType: 'Bearer',
      expiresIn: 900,
      user: { id: user.id, email: client.email, firstName: 'Alex', lastName: 'Morgan' },
    });

    assert.match(client.refreshToken, /^[\w-]{43}$/);
    assert.ok(!text.includes(client.refreshToken));
    const [, ...attributes] = client.lastSetCookie.split('; ');
    assert.ok(client.maxAge > 2_591_900 && client.maxAge <= 2_592_000);
    assert.deepEqual(attributes.filter((item) => !/^(Expires|Max-Age)=/.test(item)).sort(), [
      'HttpOnly',
      'Path=/api/v1/auth',
      'SameSite=Lax',
    ]);

    const [header, payload] = String(accessToken)
      .split('.')
      .slice(0, 2)
      .map((part) => JSON.parse(Buffer.from(part, 'base64url').toString()) as object);
    assert.deepEqual(header, { alg: 'HS256', typ: 'JWT' });
    const { iat, exp, ...claims } = payload as Record<string, unknown>;
    assert.equal(Number(exp) - Number(iat), 900);
    assert.deepEqual(claims, {
      sub: user.id,
      sid: client.sessionId,
      iss: 'nodewatch-api',
      aud: 'nodewatch',
    });
  });

  test('answers in the same way for a wrong password and an unknown account', async () => {
    const client = new Client();
    await client.register();
    const withoutPassword = await db.user.create({
      data: { email: `${randomUUID()}@example.test`, firstName: '', lastName: '' },
    });
    const answers = [
      await client.login('not the right password'),
      await new Client().login(),
      await new Client(withoutPassword.email).login(),
    ].map(({ status, json }) => ({ status, code: json['code'], message: json['message'] }));
    const expected = {
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'The email address or password is incorrect',
    };
    assert.deepEqual(answers, [expected, expected, expected]);
    assert.equal(client.cookie, '');
  });

  test('uses a secure cookie in production', async () => {
    const { app, baseUrl } = await startApp(config({ NODE_ENV: 'production' }));
    try {
      const client = new Client(undefined, `${baseUrl}/api/v1/auth`);
      await client.register();
      await client.login();
      assert.match(client.lastSetCookie, /^__Secure-nodewatch_refresh=.*; HttpOnly; Secure; /);
      assert.equal((await client.send('POST', 'refresh')).status, 200);
      await client.send('POST', 'logout');
      assert.match(
        client.lastSetCookie,
        /^__Secure-nodewatch_refresh=; Path=\/api\/v1\/auth; Expires=Thu, 01 Jan 1970 .*; HttpOnly; Secure; SameSite=Lax$/,
      );
    } finally {
      await app.close();
    }
  });
});

describe('access tokens', () => {
  test('give access to the current account', async () => {
    const client = await signedIn();
    const { status, json, text } = await client.send('GET', 'me');
    assert.equal(status, 200);
    assert.equal(json['email'], client.email);
    assert.deepEqual(Object.keys(json).sort(), [
      'createdAt',
      'email',
      'emailVerifiedAt',
      'firstName',
      'id',
      'lastName',
      'updatedAt',
    ]);
    assert.doesNotMatch(text, /hash|digest|argon2/i);
  });

  test('are rejected when they are expired, foreign, changed or unsigned', async () => {
    const client = await signedIn();
    const { json } = await client.send('GET', 'me');
    const sub = String(json['id']);
    const claims = { sub, sid: client.sessionId, iss: 'nodewatch-api', aud: 'nodewatch' };
    const secret = TEST_JWT_SECRET;
    const jwt = new JwtService();
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const [header, , signature] = client.accessToken.split('.');
    const now = Math.floor(Date.now() / 1000);

    const check = (accessToken: string) => {
      const other = new Client();
      other.accessToken = accessToken;
      return other.status();
    };
    // Shows that the rejected tokens below differ from a valid one only in the tested part.
    assert.equal(await check(jwt.sign(claims, { secret, expiresIn: 60 })), 200);
    for (const [name, token] of [
      ['expired', jwt.sign({ ...claims, exp: now - 1 }, { secret })],
      ['wrong key', jwt.sign(claims, { secret: `${secret}x`, expiresIn: 60 })],
      ['wrong issuer', jwt.sign({ ...claims, iss: 'other' }, { secret, expiresIn: 60 })],
      ['wrong audience', jwt.sign({ ...claims, aud: 'other' }, { secret, expiresIn: 60 })],
      ['wrong algorithm', jwt.sign(claims, { secret, algorithm: 'HS512', expiresIn: 60 })],
      ['no session', jwt.sign({ ...claims, sid: undefined }, { secret, expiresIn: 60 })],
      ['unknown session', jwt.sign({ ...claims, sid: randomUUID() }, { secret, expiresIn: 60 })],
      ['another user', jwt.sign({ ...claims, sub: randomUUID() }, { secret, expiresIn: 60 })],
      [
        'unsigned',
        `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ ...claims, exp: now + 60 })}.`,
      ],
      ['changed', `${header}.${encode({ ...claims, exp: now + 9999 })}.${signature}`],
      ['refresh token', client.refreshToken],
    ] as const) {
      assert.equal(await check(token), 401, name);
    }
  });

  test('stop working when the session expires', async () => {
    const client = await signedIn();
    const expired = { expiresAt: new Date(Date.now() - 1000) };
    await db.session.update({ where: { id: client.sessionId }, data: expired });
    assert.equal(await client.status(), 401);
    assert.equal((await client.send('POST', 'refresh')).status, 401);
    assert.equal(client.cookie, '', 'the useless cookie is removed');
  });
});

describe('refresh tokens', () => {
  test('are stored as digests and replaced without extending the session', async () => {
    const client = await signedIn();
    const first = client.refreshToken;
    const session = { id: client.sessionId };
    const past = new Date(Date.now() - DAY_MS);
    const expiresAt = new Date(Date.now() + 10 * DAY_MS);
    await db.session.update({ where: session, data: { lastActivityAt: past, expiresAt } });

    const { status, json, text } = await client.send('POST', 'refresh');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(json).sort(), ['accessToken', 'expiresIn', 'tokenType']);
    assert.ok(client.maxAge > 863_900 && client.maxAge <= 864_000, 'the cookie ends with it');
    assert.notEqual(client.refreshToken, first);
    assert.ok(!text.includes(client.refreshToken));
    assert.equal(client.sessionId, session.id);
    assert.equal(await client.status(), 200);

    const stored = await db.session.findUniqueOrThrow({
      where: session,
      include: { refreshTokens: { orderBy: { createdAt: 'asc' } } },
    });
    assert.deepEqual(stored.expiresAt, expiresAt);
    assert.ok(stored.lastActivityAt > past);
    const [old, current] = stored.refreshTokens;
    assert.equal(stored.refreshTokens.length, 2);
    assert.ok(old?.consumedAt);
    assert.equal(current?.consumedAt, null);
    assert.equal(current?.rotatedFromId, old.id);
    assert.deepEqual(current?.expiresAt, expiresAt);
    const digest = (token: string) => createHash('sha256').update(token).digest('hex');
    assert.equal(old.tokenDigest, digest(first));
    assert.equal(current?.tokenDigest, digest(client.refreshToken));
  });

  test('end the affected session when they are used twice', async () => {
    const client = await signedIn();
    const other = await client.signInElsewhere();
    const thief = new Client(client.email);
    thief.cookie = client.cookie;
    assert.equal((await client.send('POST', 'refresh')).status, 200);

    const reuse = await thief.send('POST', 'refresh');
    assert.equal(reuse.status, 401);
    assert.equal(reuse.json['code'], 'INVALID_REFRESH_TOKEN');
    assert.equal(await client.status(), 401, 'the access token of the session is rejected');
    assert.equal((await client.send('POST', 'refresh')).status, 401);
    assert.equal(await other.status(), 200, 'other sessions are not affected');
  });

  test('can be exchanged only once by simultaneous requests', async () => {
    for (let round = 0; round < 5; round++) {
      const client = await signedIn();
      const copies = Array.from({ length: 8 }, () => {
        const copy = new Client(client.email);
        copy.cookie = client.cookie;
        return copy;
      });
      const results = await Promise.all(copies.map((copy) => copy.send('POST', 'refresh')));
      const statuses = results.map(({ status }) => status).sort();
      assert.deepEqual(statuses, [200, ...Array<number>(7).fill(401)]);
      assert.equal(await db.refreshToken.count({ where: { sessionId: client.sessionId } }), 2);
      assert.equal(await client.status(), 401, 'the reuse ends the session');
    }
  });

  test('survive a database that is too busy to answer', async () => {
    const small = await startApp(config({ DATABASE_POOL_MAX: '1' }));
    try {
      const client = await signedIn();
      const busy = new Client(client.email, `${small.baseUrl}/api/v1/auth`);
      busy.cookie = client.cookie;
      const blocker = small.app.get(DatabaseService).client.$queryRaw`SELECT 1 FROM pg_sleep(3)`;
      const [{ status }] = await Promise.all([busy.send('POST', 'refresh'), blocker]);
      assert.equal(status, 503);
      assert.equal((await busy.send('POST', 'refresh')).status, 200);
    } finally {
      await small.app.close();
    }
  });
});

describe('sessions', () => {
  test('are listed with safe details, and only those of the user', async () => {
    const client = await signedIn();
    await signedIn();
    const other = new Client(client.email);
    await other.login(PASSWORD, { 'User-Agent': `Browser\t<b>${'x'.repeat(400)}` });

    const { json, text } = await client.send('GET', 'sessions');
    const sessions = Object.values(json) as Record<string, unknown>[];
    assert.equal(sessions.length, 2);
    const current = sessions.find((session) => session['isCurrent']);
    const second = sessions.find((session) => !session['isCurrent']);
    assert.equal(current?.['id'], client.sessionId);
    assert.equal(second?.['id'], other.sessionId);
    assert.deepEqual(Object.keys(second ?? {}).sort(), [
      'createdAt',
      'expiresAt',
      'id',
      'isCurrent',
      'lastActivityAt',
      'userAgent',
    ]);
    assert.equal(String(second?.['userAgent']).length, 256);
    assert.match(String(second?.['userAgent']), /^Browser<b>x+$/);
    assert.doesNotMatch(text, /digest|token/i);
  });

  test('end at sign-out, also after the access token has expired', async () => {
    const client = await signedIn();
    const other = await client.signInElsewhere();
    const { accessToken, cookie } = client;
    client.accessToken = 'expired';
    assert.equal((await client.send('POST', 'logout')).status, 204);
    assert.match(
      client.lastSetCookie,
      /^nodewatch_refresh=; Path=\/api\/v1\/auth; Expires=Thu, 01/,
    );

    client.accessToken = accessToken;
    assert.equal(await client.status(), 401);
    client.cookie = cookie;
    assert.equal((await client.send('POST', 'refresh')).status, 401);
    assert.equal(await other.status(), 200);
    assert.equal((await client.send('POST', 'logout')).status, 204, 'signing out twice is safe');
  });

  test('end at sign-out when only the access token is sent', async () => {
    const client = await signedIn();
    client.cookie = '';
    assert.equal((await client.send('POST', 'logout')).status, 204);
    assert.equal(await client.status(), 401);
  });

  test('all end at sign-out from all devices', async () => {
    const client = await signedIn();
    const other = await client.signInElsewhere();
    const stranger = await signedIn();
    assert.equal((await client.send('POST', 'logout-all')).status, 204);
    assert.equal(client.cookie, '');
    assert.equal(await client.status(), 401);
    assert.equal(await other.status(), 401);
    assert.equal((await other.send('POST', 'refresh')).status, 401);
    assert.equal(await stranger.status(), 200);
  });

  test('can be ended one by one, but only by their owner', async () => {
    const client = await signedIn();
    const other = await client.signInElsewhere();
    const stranger = await signedIn();

    const foreign = await stranger.send('DELETE', `sessions/${client.sessionId}`);
    const unknown = await stranger.send('DELETE', `sessions/${randomUUID()}`);
    assert.equal(foreign.status, 404);
    assert.equal(foreign.json['code'], 'SESSION_NOT_FOUND');
    assert.equal(foreign.json['message'], unknown.json['message']);
    assert.equal((await stranger.send('DELETE', 'sessions/1')).json['code'], 'VALIDATION_ERROR');
    assert.equal(await client.status(), 200);

    assert.equal((await client.send('DELETE', `sessions/${other.sessionId}`)).status, 204);
    assert.equal(await other.status(), 401);
    assert.equal((await client.send('DELETE', `sessions/${other.sessionId}`)).status, 404);
    assert.notEqual(client.cookie, '');
    assert.equal((await client.send('DELETE', `sessions/${client.sessionId}`)).status, 204);
    assert.equal(client.cookie, '', 'ending the current session removes its cookie');
  });

  test('are deleted after they have ended', async () => {
    const [active, expired, revoked, recentlyRevoked] = [
      await signedIn(),
      await signedIn(),
      await signedIn(),
      await signedIn(),
    ];
    for (const client of [active, expired, revoked]) await client.send('POST', 'refresh');
    const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
    const change = (client: Client, data: object) =>
      db.session.update({ where: { id: client.sessionId }, data });
    await change(expired, { expiresAt: ago(0) });
    await change(revoked, { revokedAt: ago(8) });
    await change(recentlyRevoked, { revokedAt: ago(1) });

    await running.app.get(SessionService).deleteEnded();
    const exists = async (client: Client) =>
      (await db.session.count({ where: { id: client.sessionId } })) === 1;
    assert.deepEqual(await Promise.all([active, expired, revoked, recentlyRevoked].map(exists)), [
      true,
      false,
      false,
      true,
    ]);
    const orphans = { where: { sessionId: expired.sessionId } };
    assert.equal(await db.refreshToken.count(orphans), 0);
    assert.equal(await active.status(), 200);
  });
});

describe('changing the name', () => {
  const rename = (client: Client, body: unknown) => client.send('PATCH', 'me', body);
  const stored = (client: Client) =>
    db.user.findUniqueOrThrow({
      where: { email: client.email },
      include: { credential: true, memberships: true, sessions: { orderBy: { createdAt: 'asc' } } },
    });

  test('changes nothing else, and only the own account', async () => {
    const client = await signedIn();
    const elsewhere = await client.signInElsewhere();
    const stranger = await signedIn();
    const [before, foreign] = [await stored(client), await stored(stranger)];
    const { status, json } = await rename(client, { firstName: '  Zoë ', lastName: "O'Neil-Łuk " });
    assert.equal(status, 200);
    const { updatedAt, ...after } = await stored(client);
    assert.deepEqual(json, {
      id: before.id,
      email: client.email,
      firstName: 'Zoë',
      lastName: "O'Neil-Łuk",
      emailVerifiedAt: null,
      createdAt: before.createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    });
    assert.deepEqual(
      { ...after, updatedAt: before.updatedAt },
      { ...before, firstName: 'Zoë', lastName: "O'Neil-Łuk" },
    );
    assert.ok(updatedAt > before.updatedAt);
    assert.deepEqual(await stored(stranger), foreign);
    assert.equal(client.lastSetCookie, '');
    assert.equal((await elsewhere.send('GET', 'me')).json['firstName'], 'Zoë');
    assert.equal((await elsewhere.send('POST', 'refresh')).status, 200);
  });

  test('accepts names of every script', async () => {
    const client = await signedIn();
    for (const [firstName, lastName] of [
      ['Әлихан', 'Аманқұлов'],
      ['美咲', '山田'],
      ['نور', 'الدين'],
      ['X', 'x'.repeat(100)],
    ]) {
      const { status, json } = await rename(client, { firstName, lastName });
      assert.deepEqual([status, json['firstName'], json['lastName']], [200, firstName, lastName]);
    }
  });

  test('writes nothing when the name stays the same', async () => {
    const client = await signedIn();
    const before = await stored(client);
    const { status, json } = await rename(client, { firstName: ' Alex', lastName: 'Morgan' });
    assert.deepEqual([status, json['firstName']], [200, 'Alex']);
    assert.deepEqual(await stored(client), before);
  });

  test('rejects invalid names and every other field', async () => {
    const client = await signedIn();
    const before = await stored(client);
    const name = { firstName: 'Other', lastName: 'Name' };
    for (const [body, field] of [
      [{ ...name, firstName: '   ' }, 'firstName'],
      [{ ...name, lastName: '' }, 'lastName'],
      [{ ...name, lastName: 'x'.repeat(101) }, 'lastName'],
      [{ ...name, firstName: 'A\u0000b' }, 'firstName'],
      [{ ...name, firstName: ['Other'] }, 'firstName'],
      [{ firstName: 'Other' }, 'lastName'],
      ...['id', 'userId', 'email', 'emailVerifiedAt', 'password', 'role', 'createdAt'].map(
        (extra) => [{ ...name, [extra]: 'x' }, extra] as const,
      ),
    ] as const) {
      const { status, json } = await rename(client, body);
      assert.deepEqual([status, json['code']], [400, 'VALIDATION_ERROR'], field);
      assert.deepEqual(
        (json['errors'] as { field: string }[]).map((error) => error.field),
        [field],
      );
    }
    assert.deepEqual(await stored(client), before);
  });
});

describe('signing out all other sessions', () => {
  const logoutOthers = (client: Client) => client.send('POST', 'logout-others');
  const countActive = (client: Client) =>
    db.session.count({ where: { user: { email: client.email }, revokedAt: null } });

  test('keeps this one, and those of other accounts', async () => {
    const client = await signedIn();
    const others = [await client.signInElsewhere(), await client.signInElsewhere()];
    const stranger = await signedIn();
    const { status, json } = await logoutOthers(client);
    assert.deepEqual([status, json], [200, { revokedSessions: 2 }]);
    assert.equal(client.lastSetCookie, '', 'the cookie stays as it is');
    for (const other of others) {
      // The access tokens were issued a moment ago, and stop working at once.
      assert.equal(await other.status(), 401);
      assert.equal((await other.send('POST', 'refresh')).json['code'], 'INVALID_REFRESH_TOKEN');
    }
    assert.equal(await client.status(), 200);
    assert.equal((await client.send('POST', 'refresh')).status, 200);
    assert.equal(await stranger.status(), 200);
    assert.deepEqual((await logoutOthers(client)).json, { revokedSessions: 0 });
  });

  test('counts only sessions that were still active', async () => {
    const client = await signedIn();
    const [expired, revoked] = [await client.signInElsewhere(), await client.signInElsewhere()];
    await db.session.update({
      where: { id: expired.sessionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await revoked.send('POST', 'logout');
    const read = () => db.session.findMany({ where: { user: { email: client.email } } });
    const before = await read();
    assert.deepEqual((await logoutOthers(client)).json, { revokedSessions: 0 });
    assert.deepEqual(await read(), before);
  });

  test('ignores a session that the client names', async () => {
    const client = await signedIn();
    const other = await client.signInElsewhere();
    const path = `logout-others?sessionId=${other.sessionId}`;
    assert.equal((await client.send('POST', path, { sessionId: other.sessionId })).status, 200);
    assert.deepEqual([await client.status(), await other.status()], [200, 401]);
  });

  test('ends nothing for a session that is over', async () => {
    const client = await signedIn();
    const other = await client.signInElsewhere();
    const { id } = await db.user.findUniqueOrThrow({ where: { email: client.email } });
    const user = { id, sessionId: client.sessionId };
    await db.session.update({
      where: { id: client.sessionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await logoutOthers(client)).status, 401);
    // It can also end after the guard has let the request in.
    await assert.rejects(running.app.get(AuthService).logoutOthers(user), {
      code: 'UNAUTHORIZED',
    });
    assert.equal(await other.status(), 200);
  });

  test('leaves exactly one session when several ask at the same time', async () => {
    for (let round = 0; round < 5; round++) {
      const client = await signedIn();
      const all = [
        client,
        await client.signInElsewhere(),
        await client.signInElsewhere(),
        await client.signInElsewhere(),
      ];
      const answers = await Promise.all(all.map(logoutOthers));
      const statuses = answers.map(({ status }) => status);
      assert.deepEqual(statuses.sort(), [200, 401, 401, 401]);
      assert.equal(await countActive(client), 1);
      const after = await Promise.all(all.map((each) => each.status()));
      assert.deepEqual(after.sort(), [200, 401, 401, 401]);
    }
  });

  test('also ends sessions that are renewed or ended at the same time', async () => {
    for (let round = 0; round < 5; round++) {
      const client = await signedIn();
      const others = await Promise.all(Array.from({ length: 4 }, () => client.signInElsewhere()));
      const [answer, single] = await Promise.all([
        logoutOthers(client),
        client.send('DELETE', `sessions/${others[0]?.sessionId}`),
        ...others.slice(1).map((other) => other.send('POST', 'refresh')),
      ]);
      assert.equal(answer.status, 200);
      assert.ok([204, 404].includes(single.status));
      // Whoever got new tokens in time cannot use them either.
      for (const other of others) {
        assert.equal(await other.status(), 401);
        assert.equal((await other.send('POST', 'refresh')).status, 401);
      }
      assert.equal(await client.status(), 200);
      assert.equal(await countActive(client), 1);
    }
  });

  test('keeps a session that starts afterwards', async (t) => {
    const client = await signedIn();
    const passwords = running.app.get(PasswordService);
    const original = passwords.verify.bind(passwords);
    t.mock.method(passwords, 'verify', async (hash: string | undefined, password: string) => {
      const isValid = await original(hash, password);
      // Signing in has begun, but its session does not exist yet.
      assert.equal((await logoutOthers(client)).status, 200);
      return isValid;
    });
    const late = await client.signInElsewhere();
    assert.deepEqual([await client.status(), await late.status()], [200, 200]);
  });

  test('never outlives a password change at the same time', async () => {
    for (let round = 0; round < 5; round++) {
      const client = await signedIn();
      const other = await client.signInElsewhere();
      const body = { currentPassword: PASSWORD, newPassword: 'another long passphrase' };
      const [changed, answer] = await Promise.all([
        client.send('POST', 'change-password', body),
        logoutOthers(other),
      ]);
      assert.ok([200, 401].includes(changed.status));
      assert.ok([200, 401].includes(answer.status));
      if (changed.status === 200) assert.equal(await countActive(client), 0);
    }
  });
});

test('changes of the account are limited, for each kind', async () => {
  const limited = await startApp(config({ AUTH_ACCOUNT_CHANGE_LIMIT: '2' }));
  try {
    const client = new Client(undefined, `${limited.baseUrl}/api/v1/auth`);
    await client.register();
    await client.login();
    const name = { firstName: 'New', lastName: 'Name' };
    for (const [method, path, body] of [
      ['PATCH', 'me', name],
      ['POST', 'logout-others', undefined],
    ] as const) {
      const statuses = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        statuses.push((await client.send(method, path, body)).status);
      }
      assert.deepEqual(statuses, [200, 200, 429], path);
    }
    assert.equal(await client.status(), 200);
  } finally {
    await limited.app.close();
  }
});

test('failed sign-ins are limited per account, and the limit ends by itself', async () => {
  const limits = { AUTH_RATE_LIMIT_WINDOW_SECONDS: '2', AUTH_LOGIN_LIMIT_PER_ACCOUNT: '3' };
  const { app, baseUrl } = await startApp(config(limits));
  try {
    const url = `${baseUrl}/api/v1/auth`;
    const client = new Client(undefined, url);
    const other = new Client(undefined, url);
    await client.register();
    await other.register();
    for (let i = 0; i < 3; i++) assert.equal((await client.login('wrong')).status, 401);
    assert.equal((await client.login()).status, 429, 'even with the right password');
    assert.equal((await other.login()).status, 200);
    await delay(2100);
    assert.equal((await client.login()).status, 200);
  } finally {
    await app.close();
  }
});

test('no secret reaches the logs, and token reuse is reported', async (t) => {
  const { app, baseUrl } = await startApp(config({ LOG_LEVEL: 'verbose' }));
  const lines = captureOutput(t);
  try {
    const client = new Client(undefined, `${baseUrl}/api/v1/auth`);
    await client.register();
    await client.register();
    await client.login('a wrong password');
    await client.login();
    const secrets = [PASSWORD, 'a wrong password', client.refreshToken, client.accessToken];
    const { cookie } = client;
    await client.send('POST', 'refresh');
    secrets.push(client.refreshToken, client.accessToken, client.email);
    client.cookie = cookie;
    await client.send('POST', 'refresh');
    await client.send('POST', 'logout');
    await delay(50);

    const output = lines.join('');
    assert.match(output, /Session revoked because a refresh token was reused/);
    assert.match(output, /"path":"\/api\/v1\/auth\/login"/);
    for (const secret of secrets) {
      assert.ok(secret);
      assert.ok(!output.includes(secret));
    }
    assert.doesNotMatch(output, /argon2id|nodewatch_refresh/);
  } finally {
    await app.close();
  }
});
