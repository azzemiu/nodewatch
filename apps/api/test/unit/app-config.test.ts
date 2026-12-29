import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, loadConfig } from '../../src/config/app-config.js';
import { spawnApi } from '../support.js';

const DATABASE_URL = 'postgresql://nodewatch:database-secret@127.0.0.1:5434/nodewatch';
const JWT_SECRET = 'signing-secret-0123456789abcdef-0123';
const PRODUCTION = {
  NODE_ENV: 'production',
  CORS_ORIGIN: 'https://a.example.com',
  APP_URL: 'https://a.example.com',
  MAIL_HOST: 'smtp.example.com',
  MAIL_FROM: 'Nodewatch <noreply@example.com>',
};

function load(env: Record<string, string>, databaseUrl = DATABASE_URL) {
  return loadConfig(
    { NODE_ENV: 'development', AUTH_JWT_SECRET: JWT_SECRET, ...env },
    () => databaseUrl,
  );
}

function problemsOf(env: Record<string, string>, databaseUrl?: string): readonly string[] {
  try {
    load(env, databaseUrl);
  } catch (error) {
    assert.ok(error instanceof ConfigError);
    return error.problems;
  }
  return [];
}

test('development defaults need only a signing secret', () => {
  const config = load({});
  assert.equal(config.environment, 'development');
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 3000);
  assert.equal(config.prefix, 'api');
  assert.deepEqual(config.corsOrigins, ['http://localhost:5173']);
  assert.equal(config.logLevel, 'debug');
  assert.equal(config.swaggerEnabled, true);
  assert.equal(config.database.url, DATABASE_URL);
  assert.equal(config.trustedProxyHops, 0);
  assert.equal(config.auth.accessTokenTtlSeconds, 900);
  assert.equal(config.auth.sessionTtlDays, 30);
  assert.equal(config.auth.cookieSecure, false);
  assert.equal(config.invitations.maxWorkspacePeople, 200);
  assert.deepEqual(config.assets, { maxPerWorkspace: 10_000, maxLocations: 1000, maxTags: 200 });
});

test('production requires CORS origins and turns the documentation off', () => {
  assert.deepEqual(problemsOf({ ...PRODUCTION, CORS_ORIGIN: '' }), [
    'CORS_ORIGIN is required in production',
  ]);
  const production = { ...PRODUCTION };
  assert.equal(load(production).swaggerEnabled, false);
  assert.equal(load(production).logLevel, 'info');
  assert.equal(load({ ...production, SWAGGER_ENABLED: 'true' }).swaggerEnabled, true);
});

test('several CORS origins are accepted', () => {
  const { corsOrigins } = load({ CORS_ORIGIN: 'https://a.example.com, http://localhost:5173' });
  assert.deepEqual(corsOrigins, ['https://a.example.com', 'http://localhost:5173']);
});

test('the environment has no default, so that nothing starts with weaker settings by mistake', () => {
  const read = () => assert.fail('No other setting may be read');
  assert.throws(() => loadConfig({ AUTH_JWT_SECRET: JWT_SECRET }, read), {
    name: 'ConfigError',
    message: /- NODE_ENV must be set to one of: development, test, production$/,
  });
  for (const missing of ['', '  ']) {
    assert.deepEqual(problemsOf({ NODE_ENV: missing }), [
      'NODE_ENV must be set to one of: development, test, production',
    ]);
  }
});

test('the API stops at once without an environment', async () => {
  const { exited, output } = spawnApi({ NODE_ENV: '' });
  assert.deepEqual(await exited, [1, null]);
  assert.equal(
    output().trim(),
    'Invalid configuration:\n- NODE_ENV must be set to one of: development, test, production',
  );
});

for (const environment of ['development', 'test', 'production'] as const) {
  test(`${environment} has its own defaults, and only development the weakest`, () => {
    const config = load({ ...PRODUCTION, NODE_ENV: environment });
    assert.equal(config.environment, environment);
    assert.equal(config.swaggerEnabled, environment === 'development');
    assert.equal(config.auth.cookieSecure, environment === 'production');
    assert.equal(config.mail.requireTls, environment === 'production');
  });
}

for (const [name, value] of [
  ['NODE_ENV', 'staging'],
  ['NODE_ENV', 'Production'],
  ['NODE_ENV', 'prod'],
  ['API_HOST', 'http://localhost'],
  ['API_PORT', '0'],
  ['API_PORT', '65536'],
  ['API_PORT', '3000abc'],
  ['API_PORT', '1e3'],
  ['API_PREFIX', '/api'],
  ['API_PREFIX', 'api/:id'],
  ['CORS_ORIGIN', '*'],
  ['CORS_ORIGIN', 'https://a.example.com/path'],
  ['CORS_ORIGIN', 'https://a.example.com,'],
  ['LOG_LEVEL', 'loud'],
  ['SWAGGER_ENABLED', 'yes'],
  ['AUTH_JWT_SECRET', ''],
  ['AUTH_JWT_SECRET', 'too-short-a-secret'],
  ['AUTH_ACCESS_TOKEN_TTL_SECONDS', '0'],
  ['AUTH_SESSION_TTL_DAYS', '366'],
  ['AUTH_COOKIE_SECURE', 'maybe'],
  ['AUTH_LOGIN_LIMIT_PER_ACCOUNT', '0'],
  ['AUTH_EMAIL_LIMIT_PER_ACCOUNT', '0'],
  ['INVITATION_LIMIT_PER_USER', '0'],
  ['WORKSPACE_MAX_PEOPLE', '0'],
  ['WORKSPACE_MAX_ASSETS', '0'],
  ['WORKSPACE_MAX_LOCATIONS', 'many'],
  ['WORKSPACE_MAX_TAGS', '-1'],
  ['INVITATION_TTL_DAYS', '31'],
  ['INVITATION_RESEND_COOLDOWN', '59'],
  ['INVITATION_RECIPIENT_LIMIT', '0'],
  ['INVITATION_CONFIRMATION_MAX_AGE_DAYS', '366'],
  ['API_TRUSTED_PROXY_HOPS', '-1'],
  ['APP_URL', 'localhost:5173'],
  ['APP_URL', 'https://a.example.com/app'],
  ['APP_URL', 'javascript:alert(1)'],
  ['EMAIL_VERIFICATION_TTL', '24h'],
  ['PASSWORD_RESET_TTL', '10'],
  ['EMAIL_RESEND_COOLDOWN', '0'],
  ['MAIL_HOST', 'smtp://localhost'],
  ['MAIL_PORT', '0'],
  ['MAIL_SECURE', 'tls'],
  ['MAIL_USER', 'user-without-password'],
  ['MAIL_FROM', 'Nodewatch'],
  ['MAIL_FROM', 'a@example.com, b@example.com'],
  ['MAIL_FROM', 'Nodewatch\r\nBcc: x <a@example.com>'],
  ['DATABASE_POOL_MAX', '0'],
  ['DATABASE_STATEMENT_TIMEOUT_MS', '-1'],
] as const) {
  test(`${name}=${value} is rejected`, () => {
    const problems = problemsOf({ [name]: value });
    assert.equal(problems.length, 1);
    assert.ok(problems[0]?.startsWith(name));
  });
}

test('all problems are reported together, without the values', () => {
  const problems = problemsOf(
    { API_PORT: 'port-secret', LOG_LEVEL: 'level-secret', AUTH_JWT_SECRET: 'jwt-secret' },
    'mysql://user:database-secret@host/db',
  );
  assert.equal(problems.length, 4);
  assert.doesNotMatch(problems.join(), /secret/);
});

test('a missing database configuration is reported as a configuration problem', () => {
  const env = { NODE_ENV: 'development', AUTH_JWT_SECRET: JWT_SECRET };
  const read = () => {
    throw new Error('No database is configured');
  };
  assert.throws(() => loadConfig(env, read), /Invalid configuration:\n- No database is configured/);
});

test('the refresh cookie requires HTTPS in production', () => {
  const production = { ...PRODUCTION };
  assert.equal(load(production).auth.cookieSecure, true);
  assert.deepEqual(problemsOf({ ...production, AUTH_COOKIE_SECURE: 'false' }), [
    'AUTH_COOKIE_SECURE must be true in production',
  ]);
});

test('the local documentation page is trusted only while it is served locally', () => {
  assert.deepEqual(load({ API_PORT: '4000' }).auth.trustedOrigins, [
    'http://localhost:5173',
    'http://localhost:4000',
    'http://127.0.0.1:4000',
  ]);
  const origins = ['https://a.example.com'];
  const production = { ...PRODUCTION };
  assert.deepEqual(load(production).auth.trustedOrigins, origins);
  assert.deepEqual(load({ ...production, SWAGGER_ENABLED: 'true' }).auth.trustedOrigins, origins);
  const withoutPage = load({ SWAGGER_ENABLED: 'false' });
  assert.deepEqual(withoutPage.auth.trustedOrigins, ['http://localhost:5173']);
});

test('mail and link settings default to local development', () => {
  const { auth, mail, appUrl } = load({});
  assert.deepEqual(mail, {
    host: '127.0.0.1',
    port: 1025,
    secure: false,
    requireTls: false,
    credentials: undefined,
    from: { name: 'Nodewatch', address: 'noreply@nodewatch.local' },
  });
  assert.equal(appUrl, 'http://localhost:5173');
  assert.equal(auth.emailVerificationTtlSeconds, 24 * 60 * 60);
  assert.equal(auth.passwordResetTtlSeconds, 30 * 60);
  assert.equal(auth.emailCooldownSeconds, 60);
});

test('production needs its own mail settings, HTTPS links and an encrypted connection', () => {
  const missing = { ...PRODUCTION, APP_URL: '', MAIL_HOST: '', MAIL_FROM: '' };
  const names = problemsOf(missing).map((problem) => problem.split(' ', 1)[0]);
  assert.deepEqual(names, ['MAIL_HOST', 'MAIL_FROM', 'APP_URL']);
  assert.equal(problemsOf({ ...PRODUCTION, APP_URL: 'http://a.example.com' }).length, 1);

  const { mail } = load({ ...PRODUCTION, MAIL_USER: 'user', MAIL_PASSWORD: 'mail-secret' });
  assert.equal(mail.port, 587);
  assert.equal(mail.requireTls, true);
  assert.deepEqual(mail.credentials, { user: 'user', password: 'mail-secret' });
  const { mail: implicit } = load({ ...PRODUCTION, MAIL_SECURE: 'true' });
  assert.equal(implicit.port, 465);
  assert.equal(implicit.requireTls, false);
});
