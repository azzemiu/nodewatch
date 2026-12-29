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
  /** Requests for a verification or reset email. */
  emailPerIp: number;
  emailPerAccount: number;
  /** Attempts to use a token from an email. */
  tokenPerIp: number;
  /** Changes of the own profile and sessions, for each endpoint. */
  accountChangePerUser: number;
  passwordChangePerUser: number;
  /** Passwords entered again before serious changes, counted together for all endpoints. */
  reauthenticationPerUser: number;
  /** New workspaces. */
  workspacePerUser: number;
  /** Changes of members and settings, for each endpoint. */
  workspaceChangePerUser: number;
  /** Changes of assets, counted together for all endpoints. */
  assetChangePerUser: number;
  /** Invitation emails, counted together for new and repeated ones. */
  invitationPerUser: number;
  invitationPerWorkspace: number;
}

export interface InvitationConfig {
  /** Members and pending invitations of one workspace together. */
  maxWorkspacePeople: number;
  ttlDays: number;
  /** Shortest time between two emails of one workspace to one address. */
  resendCooldownSeconds: number;
  /** Emails to one address within 24 hours. The database counts them, not the process. */
  recipientLimitPerWorkspace: number;
  recipientLimit: number;
  /** Longest time since the latest proof of the address to answer an invitation without its link. */
  confirmationMaxAgeDays: number;
}

/** Largest numbers for one workspace. */
export interface AssetConfig {
  /** Includes archived assets. */
  maxPerWorkspace: number;
  maxLocations: number;
  maxTags: number;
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
  emailVerificationTtlSeconds: number;
  passwordResetTtlSeconds: number;
  /** Shortest time between two messages of the same kind to one account. */
  emailCooldownSeconds: number;
  rateLimits: RateLimitConfig;
}

export interface MailConfig {
  host: string;
  port: number;
  /** TLS from the first byte. Otherwise the connection can be upgraded with STARTTLS. */
  secure: boolean;
  /** Refuses to send anything when the server does not offer STARTTLS. */
  requireTls: boolean;
  credentials: { user: string; password: string } | undefined;
  from: { name: string; address: string };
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
  readonly mail!: MailConfig;
  readonly invitations!: InvitationConfig;
  readonly assets!: AssetConfig;
  /** Origin of the web application. Links in emails point to it. */
  readonly appUrl!: string;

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

/**
 * Has no default. The rules for all other settings depend on it, so nothing is read before it is
 * known, and a forgotten value never starts the weaker settings for development.
 */
function readEnvironment(env: Env): Environment {
  const text = env['NODE_ENV']?.trim();
  const environment = ENVIRONMENTS.find((value) => value === text);
  if (environment) return environment;
  const problem = text ? 'must be one of' : 'must be set to one of';
  throw new ConfigError([`NODE_ENV ${problem}: ${ENVIRONMENTS.join(', ')}`]);
}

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
    emailVerificationTtlSeconds: reader.integer('EMAIL_VERIFICATION_TTL', 86_400, 300, 604_800),
    passwordResetTtlSeconds: reader.integer('PASSWORD_RESET_TTL', 1800, 300, 86_400),
    emailCooldownSeconds: reader.integer('EMAIL_RESEND_COOLDOWN', 60, 1, 300),
    rateLimits: {
      windowSeconds: reader.integer('AUTH_RATE_LIMIT_WINDOW_SECONDS', 900, 1, 86_400),
      registerPerIp: reader.integer('AUTH_REGISTER_LIMIT_PER_IP', 10, 1, 100_000),
      loginPerIp: reader.integer('AUTH_LOGIN_LIMIT_PER_IP', 50, 1, 100_000),
      loginPerAccount: reader.integer('AUTH_LOGIN_LIMIT_PER_ACCOUNT', 10, 1, 100_000),
      refreshPerIp: reader.integer('AUTH_REFRESH_LIMIT_PER_IP', 300, 1, 100_000),
      emailPerIp: reader.integer('AUTH_EMAIL_LIMIT_PER_IP', 20, 1, 100_000),
      emailPerAccount: reader.integer('AUTH_EMAIL_LIMIT_PER_ACCOUNT', 5, 1, 100_000),
      tokenPerIp: reader.integer('AUTH_TOKEN_LIMIT_PER_IP', 30, 1, 100_000),
      accountChangePerUser: reader.integer('AUTH_ACCOUNT_CHANGE_LIMIT', 30, 1, 100_000),
      passwordChangePerUser: reader.integer('AUTH_PASSWORD_CHANGE_LIMIT', 10, 1, 100_000),
      reauthenticationPerUser: reader.integer('AUTH_REAUTHENTICATION_LIMIT', 10, 1, 100_000),
      workspacePerUser: reader.integer('WORKSPACE_LIMIT_PER_USER', 20, 1, 100_000),
      workspaceChangePerUser: reader.integer('WORKSPACE_CHANGE_LIMIT_PER_USER', 200, 1, 100_000),
      assetChangePerUser: reader.integer('ASSET_CHANGE_LIMIT_PER_USER', 2000, 1, 100_000),
      invitationPerUser: reader.integer('INVITATION_LIMIT_PER_USER', 20, 1, 100_000),
      invitationPerWorkspace: reader.integer('INVITATION_LIMIT_PER_WORKSPACE', 50, 1, 100_000),
    },
  };
}

function readInvitationConfig(reader: EnvReader): InvitationConfig {
  return {
    maxWorkspacePeople: reader.integer('WORKSPACE_MAX_PEOPLE', 200, 1, 10_000),
    ttlDays: reader.integer('INVITATION_TTL_DAYS', 7, 1, 30),
    resendCooldownSeconds: reader.integer('INVITATION_RESEND_COOLDOWN', 60, 60, 3600),
    recipientLimitPerWorkspace: reader.integer(
      'INVITATION_RECIPIENT_LIMIT_PER_WORKSPACE',
      5,
      1,
      1000,
    ),
    recipientLimit: reader.integer('INVITATION_RECIPIENT_LIMIT', 20, 1, 1000),
    confirmationMaxAgeDays: reader.integer('INVITATION_CONFIRMATION_MAX_AGE_DAYS', 90, 1, 365),
  };
}

function readAssetConfig(reader: EnvReader): AssetConfig {
  return {
    maxPerWorkspace: reader.integer('WORKSPACE_MAX_ASSETS', 10_000, 1, 1_000_000),
    maxLocations: reader.integer('WORKSPACE_MAX_LOCATIONS', 1000, 1, 100_000),
    maxTags: reader.integer('WORKSPACE_MAX_TAGS', 200, 1, 10_000),
  };
}

const ADDRESS = String.raw`[^\s<>@,;"]+@[^\s<>@,;"]+`;
const SENDER = new RegExp(
  `^(?:(?<name>[^<>"\\r\\n]*?)\\s*<(?<named>${ADDRESS})>|(?<plain>${ADDRESS}))$`,
);

function readMailConfig(reader: EnvReader, isProduction: boolean): MailConfig {
  // The defaults are those of the local Mailpit service.
  const host = reader.text('MAIL_HOST', isProduction ? '' : '127.0.0.1');
  reader.check(
    'MAIL_HOST',
    /^[\w.:-]+$/.test(host),
    'must be a host name or an IP address. It is required in production',
  );
  const secure = reader.oneOf('MAIL_SECURE', ['true', 'false'], 'false') === 'true';
  const port = reader.integer('MAIL_PORT', isProduction ? (secure ? 465 : 587) : 1025, 1, 65535);

  const user = reader.text('MAIL_USER', '');
  const password = reader.text('MAIL_PASSWORD', '');
  reader.check('MAIL_USER', !user === !password, 'and MAIL_PASSWORD must be set together');

  const from = reader.text('MAIL_FROM', isProduction ? '' : 'Nodewatch <noreply@nodewatch.local>');
  const sender = SENDER.exec(from)?.groups;
  reader.check(
    'MAIL_FROM',
    sender !== undefined,
    'must look like "Nodewatch <noreply@example.com>". It is required in production',
  );
  return {
    host,
    port,
    secure,
    // Messages contain links that give access to accounts.
    requireTls: isProduction && !secure,
    credentials: user ? { user, password } : undefined,
    from: { name: sender?.['name'] ?? '', address: sender?.['named'] ?? sender?.['plain'] ?? '' },
  };
}

function readAppUrl(reader: EnvReader, isProduction: boolean): string {
  const appUrl = reader.text('APP_URL', isProduction ? '' : 'http://localhost:5173');
  reader.check(
    'APP_URL',
    isOrigin(appUrl) && (!isProduction || appUrl.startsWith('https:')),
    isProduction
      ? 'is required in production and must look like https://app.example.com'
      : 'must look like http://localhost:5173, without a path',
  );
  return appUrl;
}

/**
 * Validates the environment and applies defaults, except for `NODE_ENV`, which has none.
 *
 * @throws {ConfigError} when any setting is invalid.
 */
export function loadConfig(env: Env, readDatabaseUrl: () => string = loadDatabaseUrl): AppConfig {
  const environment = readEnvironment(env);
  const reader = new EnvReader(env);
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
    mail: readMailConfig(reader, isProduction),
    invitations: readInvitationConfig(reader),
    assets: readAssetConfig(reader),
    appUrl: readAppUrl(reader, isProduction),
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
