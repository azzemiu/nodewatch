import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';

const run = promisify(execFile);
const PRISMA_CLI = createRequire(import.meta.url).resolve('prisma/build/index.js');
const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));
const COMPOSE_FILE = new URL('../../../compose.yaml', import.meta.url);

/** Runs the Prisma CLI against one database and returns its output. */
export async function runPrisma(connectionString: string, ...args: string[]): Promise<string> {
  const { stdout } = await run(process.execPath, [PRISMA_CLI, ...args], {
    cwd: PACKAGE_DIR,
    env: { ...process.env, NODEWATCH_DATABASE_URL: connectionString },
  });
  return stdout;
}

/**
 * A PostgreSQL server for integration tests. It uses TEST_DATABASE_URL when that is set and
 * a disposable container otherwise. It never reads the development configuration, and it
 * works only in databases that it creates under a random name.
 */
export class TestServer {
  private readonly databases: string[] = [];

  private constructor(
    private readonly url: string,
    private readonly container: string | undefined,
  ) {}

  static async start(): Promise<TestServer> {
    const configured = process.env['TEST_DATABASE_URL'];
    const server = configured
      ? new TestServer(configured, undefined)
      : await TestServer.startContainer();
    try {
      await server.waitUntilReady();
      return server;
    } catch (error) {
      await server.stop();
      throw error;
    }
  }

  private static async startContainer(): Promise<TestServer> {
    const image = /image: (postgres:\S+)/.exec(await readFile(COMPOSE_FILE, 'utf8'))?.[1];
    if (!image) throw new Error('compose.yaml must name a PostgreSQL image');
    const password = randomBytes(16).toString('hex');
    const name = `nodewatch-test-${randomBytes(4).toString('hex')}`;
    await run('docker', [
      ...['run', '--detach', '--rm', '--name', name],
      ...['--env', `POSTGRES_PASSWORD=${password}`, '--publish', '127.0.0.1::5432'],
      ...['--tmpfs', '/var/lib/postgresql/data', image],
    ]);
    const { stdout: address } = await run('docker', ['port', name, '5432/tcp']);
    return new TestServer(`postgresql://postgres:${password}@${address.trim()}/postgres`, name);
  }

  /** Creates a database, applies all migrations unless told otherwise and returns its URL. */
  async createDatabase({ migrate = true }: { migrate?: boolean } = {}): Promise<string> {
    const name = `nodewatch_test_${randomBytes(6).toString('hex')}`;
    await this.execute(`CREATE DATABASE ${name}`);
    this.databases.push(name);
    const url = new URL(this.url);
    url.pathname = `/${name}`;
    if (migrate) await runPrisma(url.href, 'migrate', 'deploy');
    return url.href;
  }

  /** Removes the container, or the databases that were created on a configured server. */
  async stop(): Promise<void> {
    if (this.container) {
      await run('docker', ['stop', this.container]);
      return;
    }
    for (const name of this.databases) await this.execute(`DROP DATABASE ${name}`);
  }

  private async waitUntilReady(): Promise<void> {
    const deadline = Date.now() + 60_000;
    for (;;) {
      try {
        await this.execute('SELECT 1');
        return;
      } catch (error) {
        if (Date.now() > deadline) throw error;
        await delay(500);
      }
    }
  }

  private async execute(sql: string): Promise<void> {
    const client = new pg.Client({ connectionString: this.url, connectionTimeoutMillis: 2000 });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  }
}
