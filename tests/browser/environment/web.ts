import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { REPOSITORY } from './processes.js';

interface WebOptions {
  port: number;
  apiUrl: string;
  onCleanUp: (cleanUp: () => Promise<void>) => void;
}

/** The policy that docs/frontend.md describes for hosting. */
const contentSecurityPolicy = (apiUrl: string) =>
  [
    "default-src 'self'",
    `connect-src ${new URL(apiUrl).origin}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
  ].join('; ');

/** Builds the application for this run, outside the repository, and serves the result. */
export async function startWeb({ port, apiUrl, onCleanUp }: WebOptions): Promise<void> {
  const outDir = await mkdtemp(join(tmpdir(), 'nodewatch-browser-tests-'));
  onCleanUp(() => rm(outDir, { recursive: true, force: true }));

  // These win over the .env files of the developer.
  process.env['VITE_API_URL'] = apiUrl;
  process.env['VITE_APP_NAME'] = 'Nodewatch';
  const root = join(REPOSITORY, 'apps/web');
  await build({ root, logLevel: 'warn', build: { outDir, emptyOutDir: true } });

  const server = await preview({
    root,
    logLevel: 'warn',
    build: { outDir },
    preview: {
      host: 'localhost',
      port,
      strictPort: true,
      headers: { 'Content-Security-Policy': contentSecurityPolicy(apiUrl) },
    },
  });
  onCleanUp(() => server.close());
}
