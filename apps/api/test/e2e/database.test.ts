import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { type AddressInfo, connect, createServer, type Socket } from 'node:net';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { TestServer } from '@nodewatch/db/testing';
import { DatabaseService } from '../../src/database/database.service.js';
import { readJson, startApp, TEST_JWT_SECRET, testConfig } from '../support.js';

const MAIN = fileURLToPath(new URL('../../src/main.js', import.meta.url));

let server: TestServer;
let databaseUrl: string;

before(async () => {
  server = await TestServer.start();
  databaseUrl = await server.createDatabase();
});
after(() => server.stop());

/** Forwards connections to PostgreSQL and can refuse or freeze them like a failed server. */
class DatabaseProxy {
  private readonly sockets = new Set<Socket>();
  private mode: 'forward' | 'refuse' | 'freeze' = 'forward';

  private constructor(
    private readonly target: URL,
    private readonly listener = createServer((client) => this.accept(client)),
  ) {}

  static async start(target: string): Promise<DatabaseProxy> {
    const proxy = new DatabaseProxy(new URL(target));
    proxy.listener.listen(0, '127.0.0.1');
    await once(proxy.listener, 'listening');
    return proxy;
  }

  get url(): string {
    const url = new URL(this.target);
    url.port = String((this.listener.address() as AddressInfo).port);
    return url.href;
  }

  fail(mode: 'refuse' | 'freeze'): void {
    this.mode = mode;
    this.disconnectAll();
  }

  recover(): void {
    this.mode = 'forward';
    this.disconnectAll();
  }

  async stop(): Promise<void> {
    this.disconnectAll();
    this.listener.close();
    await once(this.listener, 'close');
  }

  private disconnectAll(): void {
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
  }

  private track(socket: Socket): void {
    this.sockets.add(socket);
    socket.on('error', () => socket.destroy());
  }

  private accept(client: Socket): void {
    this.track(client);
    if (this.mode === 'refuse') client.destroy();
    if (this.mode !== 'forward') return;
    const upstream = connect(Number(this.target.port), this.target.hostname);
    this.track(upstream);
    client.pipe(upstream).pipe(client);
  }
}

test('the API is ready and uses the configured database', async () => {
  const { app, baseUrl } = await startApp(testConfig({}, databaseUrl));
  try {
    const response = await fetch(`${baseUrl}/api/v1/health/ready`);
    assert.equal(response.status, 200);
    const { timestamp, ...body } = await readJson(response);
    assert.deepEqual(body, { status: 'ready', database: 'connected' });
    assert.ok(timestamp);

    const { client } = app.get(DatabaseService);
    const rows = await client.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    assert.equal(`/${rows[0]?.name}`, new URL(databaseUrl).pathname);
    assert.equal(await client.incident.count(), 0);
  } finally {
    await app.close();
  }
});

test('connections are reused, limited and closed on shutdown', async () => {
  const observer = await startApp(testConfig({}, databaseUrl));
  const observed = observer.app.get(DatabaseService).client;
  // The observer has a single connection, because its queries run one after another.
  const countOthers = async () => {
    const rows = await observed.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM pg_stat_activity
      WHERE datname = current_database() AND application_name = 'nodewatch'
        AND pid <> pg_backend_pid()`;
    return rows[0]?.count;
  };
  try {
    const { app } = await startApp(testConfig({ DATABASE_POOL_MAX: '3' }, databaseUrl));
    const { client } = app.get(DatabaseService);
    assert.equal(await countOthers(), 1);
    await Promise.all(
      Array.from({ length: 12 }, () => client.$queryRaw`SELECT 1 FROM pg_sleep(0.02)`),
    );
    assert.equal(await countOthers(), 3);

    await app.close();
    await delay(100);
    assert.equal(await countOthers(), 0);
  } finally {
    await observer.app.close();
  }
});

test('an outage changes readiness only, and the API recovers by itself', async () => {
  const proxy = await DatabaseProxy.start(databaseUrl);
  const { app, baseUrl } = await startApp(
    testConfig({ DATABASE_CONNECTION_TIMEOUT_MS: '3000' }, proxy.url),
  );
  const status = async (path: string) => {
    const response = await fetch(`${baseUrl}/api/v1/${path}`);
    await response.text();
    return response.status;
  };
  try {
    assert.equal(await status('health/ready'), 200);

    proxy.fail('refuse');
    assert.equal(await status('health/ready'), 503);
    assert.equal(await status('health'), 200);

    proxy.fail('freeze');
    const startedAt = performance.now();
    const answers = await Promise.all(Array.from({ length: 20 }, () => status('health/ready')));
    assert.deepEqual(new Set(answers), new Set([503]));
    assert.ok(performance.now() - startedAt < 3000, 'the check has a time limit');
    assert.equal(await status('health'), 200);

    proxy.recover();
    await delay(100);
    assert.equal(await status('health/ready'), 200);
  } finally {
    await app.close();
    await proxy.stop();
  }
});

/** Runs the real entry point in its own process. */
function spawnApi(env: Record<string, string>) {
  const child = spawn(process.execPath, [MAIN], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      LOG_LEVEL: 'info',
      AUTH_JWT_SECRET: TEST_JWT_SECRET,
      APP_URL: 'https://app.example.com',
      MAIL_HOST: '127.0.0.1',
      MAIL_FROM: 'noreply@example.test',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const collect = (chunk: Buffer) => {
    output += chunk.toString();
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  const exited = once(child, 'close') as Promise<[number | null, string | null]>;
  return { child, exited, output: () => output };
}

test('the process stops with a clear message when the configuration is invalid', async () => {
  const { exited, output } = spawnApi({
    NODEWATCH_DATABASE_URL: 'mysql://user:database-secret@localhost/x',
    API_PORT: 'abc',
    AUTH_JWT_SECRET: 'jwt-secret',
    CORS_ORIGIN: '',
  });
  const [code] = await exited;
  assert.equal(code, 1);
  assert.match(output(), /Invalid configuration:/);
  for (const name of ['API_PORT', 'AUTH_JWT_SECRET', 'CORS_ORIGIN', 'NODEWATCH_DATABASE_URL']) {
    assert.ok(output().includes(`- ${name} `), name);
  }
  assert.doesNotMatch(output(), /database-secret|jwt-secret/);
});

test(
  'the process finishes active work and exits on SIGTERM',
  {
    // Windows ends processes without delivering the signal.
    skip: process.platform === 'win32',
  },
  async () => {
    const { child, exited, output } = spawnApi({
      NODEWATCH_DATABASE_URL: databaseUrl,
      API_PORT: '39517',
      CORS_ORIGIN: 'https://app.example.com',
    });
    const deadline = Date.now() + 15_000;
    while (!output().includes('API started')) {
      assert.ok(Date.now() < deadline, output());
      await delay(50);
    }
    const ready = await fetch('http://127.0.0.1:39517/api/v1/health/ready');
    assert.equal(ready.status, 200);
    await ready.text();

    child.kill('SIGTERM');
    await exited;
    assert.match(output(), /Database disconnected/);
    assert.ok(!output().includes(new URL(databaseUrl).password));
  },
);
