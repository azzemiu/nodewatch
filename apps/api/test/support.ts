import type { TestContext } from 'node:test';
import type { DynamicModule } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApp } from '../src/app.js';
import { type AppConfig, loadConfig } from '../src/config/app-config.js';

/** Nothing listens on port 1, so connections are refused at once. */
export const UNREACHABLE_DATABASE = 'postgresql://nodewatch:database-secret@127.0.0.1:1/nodewatch';

/** Signs tokens in tests only. */
export const TEST_JWT_SECRET = 'test-signing-secret-0123456789abcdef';

/** Builds a configuration that does not depend on the shell or on local env files. */
export function testConfig(
  env: Record<string, string> = {},
  databaseUrl: string = UNREACHABLE_DATABASE,
): AppConfig {
  const defaults = {
    NODE_ENV: 'test',
    LOG_LEVEL: 'fatal',
    AUTH_JWT_SECRET: TEST_JWT_SECRET,
    // Nothing may reach the Mailpit service of the developer. Use an SmtpSink instead.
    MAIL_PORT: '1',
    // Only production needs these.
    MAIL_HOST: '127.0.0.1',
    MAIL_FROM: 'Nodewatch <noreply@example.test>',
    ...(env['NODE_ENV'] === 'production' && { APP_URL: 'https://app.example.com' }),
  };
  return loadConfig({ ...defaults, ...env }, () => databaseUrl);
}

export interface RunningApp {
  app: NestExpressApplication;
  baseUrl: string;
}

/** Starts the application on a random port. */
export async function startApp(config: AppConfig, module?: DynamicModule): Promise<RunningApp> {
  const app = await createApp(config, module);
  await app.listen(0, '127.0.0.1');
  return { app, baseUrl: await app.getUrl() };
}

export async function readJson(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

/** Collects the lines written to stdout and stderr until the test ends. */
export function captureOutput(t: TestContext): string[] {
  const lines: string[] = [];
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream);
    t.mock.method(stream, 'write', (chunk: string | Uint8Array) => {
      if (typeof chunk === 'string') lines.push(chunk);
      return write(chunk);
    });
  }
  return lines;
}
