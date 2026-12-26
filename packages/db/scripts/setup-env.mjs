import { randomBytes } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { connect, createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import { ENV_FILE } from './env.mjs';

const PREFERRED_PORT = 5433;
const LAST_PORT = 5499;

/**
 * Connecting detects listeners on all interfaces, which Windows allows a second
 * process to shadow. Listening detects ports reserved by the operating system.
 *
 * @param {number} port
 * @returns {Promise<boolean>}
 */
export async function isPortFree(port) {
  const answered = await new Promise((resolve) => {
    const socket = connect({ port, host: '127.0.0.1', timeout: 1000 });
    const finish = (/** @type {boolean} */ result) => {
      socket.destroy();
      resolve(result);
    };
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
  if (answered) return false;

  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => {
      server.close(() => resolve(true));
    });
  });
}

async function findPort() {
  for (let port = PREFERRED_PORT; port <= LAST_PORT; port++) {
    if (await isPortFree(port)) return port;
  }
  throw new Error(`No free port between ${PREFERRED_PORT} and ${LAST_PORT}.`);
}

/**
 * Adds local database settings to an environment file. Existing values are never changed.
 *
 * @param {URL | string} file
 * @returns {Promise<{ created: boolean, port?: number }>}
 */
export async function setupEnv(file) {
  let existing = '';
  try {
    existing = await readFile(file, 'utf8');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
  }

  const current = parse(existing);
  const configured = ['POSTGRES_PASSWORD', 'NODEWATCH_DATABASE_URL', 'DATABASE_URL'];
  if (configured.some((name) => current[name])) return { created: false };

  const port = Number(current['POSTGRES_PORT']) || (await findPort());
  const lines = [`POSTGRES_PASSWORD='${randomBytes(32).toString('base64url')}'`];
  if (!current['POSTGRES_PORT']) lines.push(`POSTGRES_PORT=${port}`);
  const content = `${lines.join('\n')}\n`;

  if (existing) {
    await appendFile(file, existing.endsWith('\n') ? content : `\n${content}`);
  } else {
    await writeFile(
      file,
      `# Local database settings. Never commit this file. See docs/database-operations.md.\n${content}`,
      { mode: 0o600 },
    );
  }
  return { created: true, port };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { created, port } = await setupEnv(ENV_FILE);
  console.log(
    created
      ? `Generated a local password in packages/db/.env. PostgreSQL will use port ${port}.`
      : 'packages/db/.env is already configured. Nothing was changed.',
  );
}
