import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';

export const ENV_FILE = new URL('../.env', import.meta.url);

/** @typedef {Record<string, string | undefined>} Env */

/**
 * Resolves the connection string from shell variables and packages/db/.env.
 *
 * NODEWATCH_DATABASE_URL selects another server explicitly. A DATABASE_URL in the shell is
 * never used, because it may belong to another project. In the project's own file it is
 * accepted. Otherwise the URL is built from the settings Docker Compose uses, so the
 * password is stored only once. As in Compose, the shell wins over the file for those.
 *
 * @param {Env} shell
 * @param {Env} [file]
 */
export function resolveDatabaseUrl(shell, file = {}) {
  const explicit =
    shell['NODEWATCH_DATABASE_URL'] || file['NODEWATCH_DATABASE_URL'] || file['DATABASE_URL'];
  if (explicit) return explicit;

  const password = shell['POSTGRES_PASSWORD'] || file['POSTGRES_PASSWORD'];
  if (!password) {
    const hint = shell['DATABASE_URL']
      ? ' DATABASE_URL is ignored because it may belong to another project.'
      : '';
    throw new Error(
      `No database is configured. Run "npm run db:setup", or set NODEWATCH_DATABASE_URL.${hint}`,
    );
  }
  const port = shell['POSTGRES_PORT'] || file['POSTGRES_PORT'] || '5433';
  return `postgresql://nodewatch:${encodeURIComponent(password)}@127.0.0.1:${port}/nodewatch`;
}

/** @returns {Env} */
function readEnvFile() {
  try {
    return parse(readFileSync(ENV_FILE));
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return {};
    throw error;
  }
}

/** Returns the connection string for the current shell and packages/db/.env. */
export function loadDatabaseUrl() {
  return resolveDatabaseUrl(process.env, readEnvFile());
}
