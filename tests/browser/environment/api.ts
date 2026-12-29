import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { REPOSITORY, waitUntilAnswers } from './processes.js';

interface ApiOptions {
  port: number;
  /** Origin of the web application. */
  webUrl: string;
  databaseUrl: string;
  mailPort: number;
  /** Runs when the environment stops. */
  onCleanUp: (cleanUp: () => Promise<void>) => void;
}

/** Only databases that `TestServer` has created have such a name. */
export function requireDisposable(databaseUrl: string): void {
  if (!/^\/nodewatch_test_[0-9a-f]{12}$/.test(new URL(databaseUrl).pathname)) {
    throw new Error('Browser tests work only in a database that was created for them');
  }
}

/** Starts the compiled API and returns its base URL. */
export async function startApi(options: ApiOptions): Promise<string> {
  requireDisposable(options.databaseUrl);
  // The API reads `apps/api/.env` for everything that is not set. Setting every variable keeps
  // the settings of the developer, such as a real mail server, out of the tests.
  const defaults = parseEnv(await readFile(join(REPOSITORY, 'apps/api/.env.example'), 'utf8'));
  const api = spawn(process.execPath, [join(REPOSITORY, 'apps/api/dist/main.js')], {
    env: {
      ...process.env,
      ...defaults,
      NODE_ENV: 'test',
      LOG_LEVEL: 'warn',
      SWAGGER_ENABLED: 'false',
      API_HOST: 'localhost',
      API_PORT: String(options.port),
      CORS_ORIGIN: options.webUrl,
      APP_URL: options.webUrl,
      NODEWATCH_DATABASE_URL: options.databaseUrl,
      AUTH_JWT_SECRET: randomBytes(32).toString('hex'),
      MAIL_HOST: '127.0.0.1',
      MAIL_PORT: String(options.mailPort),
      // All tests share one address. The limits for each account stay as they are.
      AUTH_REGISTER_LIMIT_PER_IP: '10000',
      AUTH_LOGIN_LIMIT_PER_IP: '10000',
      AUTH_REFRESH_LIMIT_PER_IP: '10000',
      AUTH_EMAIL_LIMIT_PER_IP: '10000',
      AUTH_TOKEN_LIMIT_PER_IP: '10000',
      // `Mailbox.waitForCooldown` waits for it.
      EMAIL_RESEND_COOLDOWN: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(api, 'exit');
  options.onCleanUp(async () => {
    api.kill();
    await exited;
  });

  // The API logs no addresses, passwords or tokens, so its warnings can be shown.
  let output = '';
  for (const stream of [api.stdout, api.stderr]) {
    stream.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
  }
  const url = `http://localhost:${options.port}/api/v1`;
  await waitUntilAnswers(`${url}/health/ready`, () => {
    if (api.exitCode !== null) throw new Error(`The API did not start:\n${output}`);
  });
  return url;
}
