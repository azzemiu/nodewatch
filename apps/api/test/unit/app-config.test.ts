import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, loadConfig } from '../../src/config/app-config.js';

const DATABASE_URL = 'postgresql://nodewatch:database-secret@127.0.0.1:5434/nodewatch';
const JWT_SECRET = 'signing-secret-0123456789abcdef-0123';

function load(env: Record<string, string>, databaseUrl = DATABASE_URL) {
  return loadConfig({ AUTH_JWT_SECRET: JWT_SECRET, ...env }, () => databaseUrl);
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
});

test('production requires CORS origins and turns the documentation off', () => {
  assert.deepEqual(problemsOf({ NODE_ENV: 'production' }), [
    'CORS_ORIGIN is required in production',
  ]);
  const production = { NODE_ENV: 'production', CORS_ORIGIN: 'https://a.example.com' };
  assert.equal(load(production).swaggerEnabled, false);
  assert.equal(load(production).logLevel, 'info');
  assert.equal(load({ ...production, SWAGGER_ENABLED: 'true' }).swaggerEnabled, true);
});

test('several CORS origins are accepted', () => {
  const { corsOrigins } = load({ CORS_ORIGIN: 'https://a.example.com, http://localhost:5173' });
  assert.deepEqual(corsOrigins, ['https://a.example.com', 'http://localhost:5173']);
});

for (const [name, value] of [
  ['NODE_ENV', 'staging'],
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
  ['API_TRUSTED_PROXY_HOPS', '-1'],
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
  const env = { AUTH_JWT_SECRET: JWT_SECRET };
  const read = () => {
    throw new Error('No database is configured');
  };
  assert.throws(() => loadConfig(env, read), /Invalid configuration:\n- No database is configured/);
});

test('the refresh cookie requires HTTPS in production', () => {
  const production = { NODE_ENV: 'production', CORS_ORIGIN: 'https://a.example.com' };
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
  const production = { NODE_ENV: 'production', CORS_ORIGIN: 'https://a.example.com' };
  assert.deepEqual(load(production).auth.trustedOrigins, origins);
  assert.deepEqual(load({ ...production, SWAGGER_ENABLED: 'true' }).auth.trustedOrigins, origins);
  const withoutPage = load({ SWAGGER_ENABLED: 'false' });
  assert.deepEqual(withoutPage.auth.trustedOrigins, ['http://localhost:5173']);
});
