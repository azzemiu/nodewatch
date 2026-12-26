import { loadDatabaseUrl } from '@nodewatch/db/env';

const ENVIRONMENTS = ['development', 'test', 'production'] as const;
/** Ordered from least to most detailed. */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'verbose'] as const;

export type Environment = (typeof ENVIRONMENTS)[number];
export type LogLevelName = (typeof LOG_LEVELS)[number];

export interface DatabaseConfig {
  url: string;
  poolMax: number;
  connectionTimeoutMs: number;
  idleTimeoutMs: number;
  statementTimeoutMs: number;
}

export interface RateLimitConfig {
  windowSeconds: number;
  registerPerIp: number;
  loginPerIp: number;
  loginPerAccount: number;
  refreshPerIp: number;
}

export interface AuthConfig {
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  /** Absolute lifetime of a session. Refreshing does not extend it. */
  sessionTtlDays: number;
  cookieSecure: boolean;
  /** Origins that may send requests authenticated by the refresh cookie. */
  trustedOrigins: readonly string[];
  rateLimits: RateLimitConfig;
}

/** Validated settings. A class, because interfaces cannot be injected. */
export class AppConfig {
  readonly environment!: Environment;
  readonly host!: string;
  readonly port!: number;
  readonly trustedProxyHops!: number;
  readonly prefix!: string;
  readonly corsOrigins!: readonly string[];
  readonly logLevel!: LogLevelName;
  readonly swaggerEnabled!: boolean;
  readonly database!: DatabaseConfig;
  readonly auth!: AuthConfig;

  constructor(values: AppConfig) {
    Object.assign(this, values);
  }
}

/** Lists every invalid setting by name. Values are left out because they may be secrets. */
export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid configuration:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
  }
}

type Env = Record<string, string | undefined>;

class EnvReader {
  readonly problems: string[] = [];

  constructor(private readonly env: Env) {}

  text(name: string, fallback: string): string {
    return this.env[name]?.trim() || fallback;
  }

  integer(name: string, fallback: number, min: number, max: number): number {
    const text = this.text(name, String(fallback));
    const value = Number(text);
    if (/^\d+$/.test(text) && value >= min && value <= max) return value;
    this.problems.push(`${name} must be a whole number between ${min} and ${max}`);
    return fallback;
  }

  oneOf<const T extends string>(name: string, allowed: readonly T[], fallback: T): T {
    const text = this.text(name, fallback);
    const match = allowed.find((value) => value === text);
    if (match) return match;
    this.problems.push(`${name} must be one of: ${allowed.join(', ')}`);
    return fallback;
  }

  check(name: string, valid: boolean, requirement: string): void {
    if (!valid) this.problems.push(`${name} ${requirement}`);
  }
}

function isOrigin(text: string): boolean {
  if (!URL.canParse(text)) return false;
  const url = new URL(text);
  return ['http:', 'https:'].includes(url.protocol) && url.origin === text;
}

/** HS256 needs a key of at least 256 bits. */
const MIN_SECRET_BYTES = 32;

function readAuthConfig(
  reader: EnvReader,
  isProduction: boolean,
  trustedOrigins: readonly string[],
): AuthConfig {
  const jwtSecret = reader.text('AUTH_JWT_SECRET', '');
  reader.check(
    'AUTH_JWT_SECRET',
    Buffer.byteLength(jwtSecret) >= MIN_SECRET_BYTES,
    `must be set to a random value of at least ${MIN_SECRET_BYTES} characters. For local development, run "npm run api:setup"`,
  );
  const cookieSecure =
    reader.oneOf('AUTH_COOKIE_SECURE', ['true', 'false'], isProduction ? 'true' : 'false') ===
    'true';
  reader.check('AUTH_COOKIE_SECURE', cookieSecure || !isProduction, 'must be true in production');

  return {
    jwtSecret,
    jwtIssuer: reader.text('AUTH_JWT_ISSUER', 'nodewatch-api'),
    jwtAudience: reader.text('AUTH_JWT_AUDIENCE', 'nodewatch'),
    accessTokenTtlSeconds: reader.integer('AUTH_ACCESS_TOKEN_TTL_SECONDS', 900, 60, 3600),
    sessionTtlDays: reader.integer('AUTH_SESSION_TTL_DAYS', 30, 1, 365),
    cookieSecure,
    trustedOrigins,
    rateLimits: {
      windowSeconds: reader.integer('AUTH_RATE_LIMIT_WINDOW_SECONDS', 900, 1, 86_400),
      registerPerIp: reader.integer('AUTH_REGISTER_LIMIT_PER_IP', 10, 1, 100_000),
      loginPerIp: reader.integer('AUTH_LOGIN_LIMIT_PER_IP', 50, 1, 100_000),
      loginPerAccount: reader.integer('AUTH_LOGIN_LIMIT_PER_ACCOUNT', 10, 1, 100_000),
      refreshPerIp: reader.integer('AUTH_REFRESH_LIMIT_PER_IP', 300, 1, 100_000),
    },
  };
}

/**
 * Validates the environment and applies defaults.
 *
 * @throws {ConfigError} when any setting is invalid.
 */
export function loadConfig(env: Env, readDatabaseUrl: () => string = loadDatabaseUrl): AppConfig {
  const reader = new EnvReader(env);
  const environment = reader.oneOf('NODE_ENV', ENVIRONMENTS, 'development');
  const isDevelopment = environment === 'development';
  const isProduction = environment === 'production';

  const host = reader.text('API_HOST', '127.0.0.1');
  reader.check('API_HOST', /^[\w.:-]+$/.test(host), 'must be a host name or an IP address');

  const prefix = reader.text('API_PREFIX', 'api');
  reader.check(
    'API_PREFIX',
    /^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(prefix),
    'must contain only lowercase letters, digits, hyphens and inner slashes',
  );

  if (isProduction) {
    reader.check('CORS_ORIGIN', Boolean(env['CORS_ORIGIN']?.trim()), 'is required in production');
  }
  const corsOrigins = reader
    .text('CORS_ORIGIN', 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim());
  reader.check(
    'CORS_ORIGIN',
    corsOrigins.every(isOrigin),
    'must list origins such as https://app.example.com, without a path or a wildcard',
  );

  let databaseUrl = '';
  try {
    databaseUrl = readDatabaseUrl();
    const isPostgres = /^postgres(ql)?:\/\//.test(databaseUrl) && URL.canParse(databaseUrl);
    reader.check('NODEWATCH_DATABASE_URL', isPostgres, 'must be a PostgreSQL connection string');
  } catch (error) {
    reader.problems.push(error instanceof Error ? error.message : 'The database is not configured');
  }

  const port = reader.integer('API_PORT', 3000, 1, 65535);
  const swaggerEnabled =
    reader.oneOf('SWAGGER_ENABLED', ['true', 'false'], isDevelopment ? 'true' : 'false') === 'true';
  // The local documentation page sends requests from the address of the API itself.
  const documentationOrigins =
    swaggerEnabled && !isProduction ? [`http://localhost:${port}`, `http://127.0.0.1:${port}`] : [];

  const config = new AppConfig({
    environment,
    host,
    port,
    trustedProxyHops: reader.integer('API_TRUSTED_PROXY_HOPS', 0, 0, 10),
    prefix,
    corsOrigins,
    logLevel: reader.oneOf('LOG_LEVEL', LOG_LEVELS, isDevelopment ? 'debug' : 'info'),
    swaggerEnabled,
    auth: readAuthConfig(reader, isProduction, [...corsOrigins, ...documentationOrigins]),
    database: {
      url: databaseUrl,
      poolMax: reader.integer('DATABASE_POOL_MAX', 10, 1, 100),
      connectionTimeoutMs: reader.integer('DATABASE_CONNECTION_TIMEOUT_MS', 5000, 100, 60_000),
      idleTimeoutMs: reader.integer('DATABASE_IDLE_TIMEOUT_MS', 30_000, 1000, 3_600_000),
      statementTimeoutMs: reader.integer('DATABASE_STATEMENT_TIMEOUT_MS', 15_000, 100, 600_000),
    },
  });
  if (reader.problems.length > 0) throw new ConfigError(reader.problems);
  return config;
}
