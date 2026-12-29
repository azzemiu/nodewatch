import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { PasswordService } from '../../src/modules/auth/services/password.service.js';
import { readJson, type RunningApp, startApp, testConfig } from '../support.js';

const ORIGIN = 'https://app.example.com';
const ACCOUNT = {
  firstName: 'Alex',
  lastName: 'Morgan',
  email: 'alex@example.test',
  password: 'a long enough passphrase',
};

test('passwords are hashed with Argon2id, a random salt and the required cost', async () => {
  const passwords = new PasswordService();
  await passwords.onModuleInit();
  const [first, second] = [await passwords.hash('secret one'), await passwords.hash('secret one')];
  assert.match(first, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.notEqual(first, second);
  assert.equal(await passwords.verify(first, 'secret one'), true);
  assert.equal(await passwords.verify(first, 'secret one '), false);
  assert.equal(await passwords.verify(undefined, 'secret one'), false);
});

// None of these requests may reach the database, which would answer with 503.
describe('authentication without a database', () => {
  let running: RunningApp;
  let api: string;

  before(async () => {
    const limits = { AUTH_REGISTER_LIMIT_PER_IP: '1000', AUTH_LOGIN_LIMIT_PER_IP: '1000' };
    running = await startApp(testConfig({ CORS_ORIGIN: ORIGIN, ...limits }));
    api = `${running.baseUrl}/api/v1/auth`;
  });
  after(() => running.app.close());

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${api}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  for (const [name, change, field] of [
    ['a missing first name', { firstName: undefined }, 'firstName'],
    ['a blank last name', { lastName: '   ' }, 'lastName'],
    ['control characters in a name', { lastName: 'a\nb' }, 'lastName'],
    ['a name that is too long', { firstName: 'a'.repeat(101) }, 'firstName'],
    ['a malformed email address', { email: 'alex' }, 'email'],
    ['an email address that is not text', { email: { a: 1 } }, 'email'],
    ['an email address outside ASCII', { email: 'älex@example.test' }, 'email'],
    ['a password of 14 characters', { password: 'a'.repeat(14) }, 'password'],
    ['a password of 129 characters', { password: 'a'.repeat(129) }, 'password'],
    ['a password that is not text', { password: 123456789012345 }, 'password'],
    ['an attempt to verify the address', { emailVerifiedAt: '2026-01-01' }, 'emailVerifiedAt'],
  ] as const) {
    test(`registration rejects ${name}`, async () => {
      const response = await post('register', { ...ACCOUNT, ...change });
      assert.equal(response.status, 400);
      const { code, errors } = await readJson(response);
      assert.equal(code, 'VALIDATION_ERROR');
      assert.deepEqual(
        (errors as { field: string }[]).map((error) => error.field),
        [field],
      );
    });
  }

  test('an unavailable database is reported as such', async () => {
    for (const [path, body] of [
      ['register', ACCOUNT],
      ['login', { email: ACCOUNT.email, password: ACCOUNT.password }],
    ] as const) {
      const response = await post(path, body);
      assert.equal(response.status, 503, path);
      assert.equal(response.headers.get('set-cookie'), null);
    }
    const refresh = await post('refresh', undefined, {
      Origin: ORIGIN,
      'X-CSRF-Protection': '1',
      Cookie: `nodewatch_refresh=${'a'.repeat(43)}`,
    });
    assert.equal(refresh.status, 503);
    assert.equal(refresh.headers.get('set-cookie'), null, 'the client may try again');
  });

  test('login accepts JSON only, which other sites cannot send', async () => {
    const response = await fetch(`${api}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ email: ACCOUNT.email, password: ACCOUNT.password }),
    });
    assert.equal(response.status, 400);
  });

  test('endpoints are protected by default', async () => {
    for (const [method, path] of [
      ['GET', 'me'],
      ['GET', 'sessions'],
      ['PATCH', 'me'],
      ['POST', 'logout-all'],
      ['POST', 'logout-others'],
      ['DELETE', 'sessions/8c0f1c1e-3f0b-4d0a-9a53-0d6f7f1a2b3c'],
    ] as const) {
      const response = await fetch(`${api}/${path}`, { method });
      assert.equal(response.status, 401, path);
      assert.equal(response.headers.get('www-authenticate'), 'Bearer');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal((await readJson(response))['code'], 'UNAUTHORIZED');
    }
  });

  for (const path of ['refresh', 'logout']) {
    test(`${path} rejects requests that another site could send`, async () => {
      const header = { 'X-CSRF-Protection': '1' };
      const attempts: Record<string, string>[] = [
        {},
        header,
        { Origin: ORIGIN },
        { Origin: 'null', ...header },
        { Origin: 'https://evil.example.com', ...header },
        { Origin: `${ORIGIN}.evil.example.com`, ...header },
        { Origin: 'http://app.example.com', ...header },
      ];
      for (const headers of attempts) {
        const response = await post(path, undefined, headers);
        assert.equal(response.status, 403);
        assert.equal((await readJson(response))['code'], 'CSRF_REJECTED');
      }
    });
  }

  test('a trusted site may send the CSRF header, and another may not', async () => {
    const preflight = (origin: string) =>
      fetch(`${api}/refresh`, {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'x-csrf-protection',
        },
      });
    const { headers } = await preflight(ORIGIN);
    assert.equal(headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(headers.get('access-control-allow-credentials'), 'true');
    assert.equal(headers.get('access-control-allow-headers'), 'x-csrf-protection');
    const denied = await preflight('https://evil.example.com');
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
  });

  test('a missing or malformed refresh token is rejected and removed', async () => {
    for (const cookie of ['', 'nodewatch_refresh=x', 'nodewatch_refresh=j%3A%7B%7D']) {
      const headers = { Origin: ORIGIN, 'X-CSRF-Protection': '1', Cookie: cookie };
      const response = await post('refresh', undefined, headers);
      assert.equal(response.status, 401);
      assert.equal((await readJson(response))['code'], 'INVALID_REFRESH_TOKEN');
      assert.match(response.headers.get('set-cookie') ?? '', /^nodewatch_refresh=;.*1970/);
    }
  });
});

describe('rate limits', () => {
  const headers = { 'Content-Type': 'application/json' };

  async function attempt(url: string, body: unknown, extra: Record<string, string> = {}) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { ...headers, ...extra },
      body: JSON.stringify(body),
    });
    return { status: response.status, response };
  }

  test('limit attempts by address and by account, for a limited time', async () => {
    const { app, baseUrl } = await startApp(
      testConfig({
        AUTH_RATE_LIMIT_WINDOW_SECONDS: '1',
        AUTH_REGISTER_LIMIT_PER_IP: '2',
        AUTH_LOGIN_LIMIT_PER_IP: '5',
        AUTH_LOGIN_LIMIT_PER_ACCOUNT: '2',
        AUTH_REFRESH_LIMIT_PER_IP: '2',
        CORS_ORIGIN: ORIGIN,
      }),
    );
    const api = `${baseUrl}/api/v1/auth`;
    try {
      const refresh = { Origin: ORIGIN, 'X-CSRF-Protection': '1' };
      const results: number[] = [];
      for (let i = 0; i < 3; i++) results.push((await attempt(`${api}/register`, {})).status);
      for (let i = 0; i < 3; i++) {
        results.push((await attempt(`${api}/refresh`, {}, refresh)).status);
      }
      assert.deepEqual(results, [400, 400, 429, 401, 401, 429]);

      // The missing password fails validation after the attempt has been counted.
      const login = (email: string) => attempt(`${api}/login`, { email });
      assert.equal((await login('one@example.test')).status, 400);
      assert.equal((await login(' ONE@example.test')).status, 400);
      const { status, response } = await login('one@example.test');
      assert.equal(status, 429, 'the account limit ignores case and spaces');
      assert.equal((await readJson(response))['code'], 'RATE_LIMITED');
      assert.equal(response.headers.get('retry-after'), '1');
      assert.equal((await login('two@example.test')).status, 400, 'other accounts still work');
      assert.equal((await login('three@example.test')).status, 400);
      assert.equal((await login('four@example.test')).status, 429, 'the address limit applies');

      await new Promise((resolve) => setTimeout(resolve, 1100));
      assert.equal((await login('one@example.test')).status, 400, 'the block ends by itself');
    } finally {
      await app.close();
    }
  });

  test('use the forwarded address only behind a configured proxy', async () => {
    for (const [hops, expected] of [
      ['0', 429],
      ['1', 400],
    ] as const) {
      const { app, baseUrl } = await startApp(
        testConfig({ API_TRUSTED_PROXY_HOPS: hops, AUTH_REGISTER_LIMIT_PER_IP: '1' }),
      );
      const url = `${baseUrl}/api/v1/auth/register`;
      try {
        await attempt(url, {}, { 'X-Forwarded-For': '192.0.2.1' });
        const second = await attempt(url, {}, { 'X-Forwarded-For': '192.0.2.2' });
        assert.equal(second.status, expected);
      } finally {
        await app.close();
      }
    }
  });
});

test('the documentation describes authentication', async () => {
  const { app, baseUrl } = await startApp(testConfig({ SWAGGER_ENABLED: 'true' }));
  try {
    const document = (await (await fetch(`${baseUrl}/docs-json`)).json()) as {
      components: { securitySchemes: Record<string, unknown> };
      paths: Record<
        string,
        Record<string, { security?: object[]; parameters: object[]; responses: object }>
      >;
    };
    const auth = Object.entries(document.paths).filter(([path]) => path.includes('/auth/'));
    const operations = auth.flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method} ${path.replace('/api/v1/auth/', '')}`),
    );
    assert.deepEqual(operations.sort(), [
      'delete sessions/{id}',
      'get me',
      'get sessions',
      'patch me',
      'post change-password',
      'post confirm-email',
      'post forgot-password',
      'post login',
      'post logout',
      'post logout-all',
      'post logout-others',
      'post refresh',
      'post register',
      'post resend-verification',
      'post reset-password',
      'post verify-email',
    ]);
    const change = document.paths['/api/v1/auth/change-password']?.['post'];
    assert.deepEqual(change?.security, [{ bearer: [] }]);
    const forgot = document.paths['/api/v1/auth/forgot-password']?.['post'];
    assert.equal(forgot?.security, undefined);
    const statuses = Object.keys(forgot?.responses ?? {});
    assert.deepEqual(statuses, ['202', '400', '429', '500', '503']);
    assert.ok(document.components.securitySchemes['bearer']);
    assert.deepEqual(document.paths['/api/v1/auth/me']?.['get']?.security, [{ bearer: [] }]);
    const refresh = document.paths['/api/v1/auth/refresh']?.['post'];
    assert.deepEqual(Object.keys(refresh?.responses ?? {}), [
      '200',
      '401',
      '403',
      '429',
      '500',
      '503',
    ]);
    assert.match(JSON.stringify(refresh?.parameters), /X-CSRF-Protection.*"required":true/);
  } finally {
    await app.close();
  }
});
