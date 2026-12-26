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

/** Validated settings. A class, because interfaces cannot be injected. */
export class AppConfig {
  readonly environment!: Environment;
  readonly host!: string;
  readonly port!: number;
  readonly prefix!: string;
  readonly corsOrigins!: readonly string[];
  readonly logLevel!: LogLevelName;
  readonly swaggerEnabled!: boolean;
  readonly database!: DatabaseConfig;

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

/**
 * Validates the environment and applies defaults.
 *
 * @throws {ConfigError} when any setting is invalid.
 */
export function loadConfig(env: Env, readDatabaseUrl: () => string = loadDatabaseUrl): AppConfig {
  const reader = new EnvReader(env);
  const environment = reader.oneOf('NODE_ENV', ENVIRONMENTS, 'development');
  const isDevelopment = environment === 'development';

  const host = reader.text('API_HOST', '127.0.0.1');
  reader.check('API_HOST', /^[\w.:-]+$/.test(host), 'must be a host name or an IP address');

  const prefix = reader.text('API_PREFIX', 'api');
  reader.check(
    'API_PREFIX',
    /^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(prefix),
    'must contain only lowercase letters, digits, hyphens and inner slashes',
  );

  if (environment === 'production') {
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

  const swaggerEnabled = reader.oneOf(
    'SWAGGER_ENABLED',
    ['true', 'false'],
    isDevelopment ? 'true' : 'false',
  );
  const config = new AppConfig({
    environment,
    host,
    port: reader.integer('API_PORT', 3000, 1, 65535),
    prefix,
    corsOrigins,
    logLevel: reader.oneOf('LOG_LEVEL', LOG_LEVELS, isDevelopment ? 'debug' : 'info'),
    swaggerEnabled: swaggerEnabled === 'true',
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
