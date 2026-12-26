import { config } from 'dotenv';

export const ENV_FILE = new URL('../.env', import.meta.url);

/**
 * Resolves the connection string. DATABASE_URL wins. Otherwise the URL is built from
 * the settings Docker Compose uses, so the password is stored only once.
 *
 * @param {Record<string, string | undefined>} env
 */
export function resolveDatabaseUrl(env) {
  if (env['DATABASE_URL']) return env['DATABASE_URL'];

  const password = env['POSTGRES_PASSWORD'];
  if (!password) {
    throw new Error(
      'No database is configured. Run "npm run db:setup", or set DATABASE_URL in the shell.',
    );
  }
  const port = env['POSTGRES_PORT'] || '5433';
  return `postgresql://nodewatch:${encodeURIComponent(password)}@127.0.0.1:${port}/nodewatch`;
}

/** Loads packages/db/.env and returns the connection string. Shell variables take precedence. */
export function loadDatabaseUrl() {
  config({ path: ENV_FILE, quiet: true });
  return resolveDatabaseUrl(process.env);
}
