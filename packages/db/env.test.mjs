import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { parse } from 'dotenv';
import { resolveDatabaseUrl } from './scripts/env.mjs';
import { isPortFree, setupEnv } from './scripts/setup-env.mjs';

/** @type {string} */
let directory;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'nodewatch-env-'));
});
after(() => rm(directory, { recursive: true }));

test('special characters in the password survive the connection string', () => {
  const password = 'a@b:c/d?e#f%g h$i&j+k';
  const url = new URL(resolveDatabaseUrl({ POSTGRES_PASSWORD: password, POSTGRES_PORT: '5440' }));
  assert.equal(decodeURIComponent(url.password), password);
  assert.equal(url.host, '127.0.0.1:5440');
  assert.equal(url.pathname, '/nodewatch');
});

test('a DATABASE_URL in the shell never redirects Nodewatch', () => {
  const foreign = 'postgresql://other:secret@other.example.test/other';
  const local = resolveDatabaseUrl({ DATABASE_URL: foreign }, { POSTGRES_PASSWORD: 'x' });
  assert.equal(new URL(local).host, '127.0.0.1:5433');
  assert.throws(
    () => resolveDatabaseUrl({ DATABASE_URL: foreign }),
    (/** @type {Error} */ error) =>
      /DATABASE_URL is ignored/.test(error.message) && !error.message.includes('secret'),
  );
});

test('an explicit Nodewatch URL wins over the local settings', () => {
  const url = 'postgresql://nodewatch.example.test/db';
  const file = { POSTGRES_PASSWORD: 'x' };
  assert.equal(resolveDatabaseUrl({ NODEWATCH_DATABASE_URL: url }, file), url);
  assert.equal(resolveDatabaseUrl({}, { ...file, NODEWATCH_DATABASE_URL: url }), url);
  assert.equal(resolveDatabaseUrl({}, { ...file, DATABASE_URL: url }), url);
});

test('a missing configuration is reported', () => {
  assert.throws(() => resolveDatabaseUrl({}, { POSTGRES_PASSWORD: '' }), /db:setup/);
});

test('setup generates a password once and never replaces it', async () => {
  const file = join(directory, 'new.env');
  assert.equal((await setupEnv(file)).created, true);
  const first = await readFile(file, 'utf8');
  assert.match(parse(first)['POSTGRES_PASSWORD'] ?? '', /^[\w-]{43}$/);
  assert.equal((await setupEnv(file)).created, false);
  assert.equal(await readFile(file, 'utf8'), first);
});

test('setup keeps existing settings', async () => {
  const url = join(directory, 'url.env');
  await writeFile(url, 'DATABASE_URL=postgresql://localhost/mine\n');
  assert.equal((await setupEnv(url)).created, false);

  const partial = join(directory, 'partial.env');
  await writeFile(partial, 'OTHER=1\nPOSTGRES_PORT=5450');
  assert.deepEqual(await setupEnv(partial), { created: true, port: 5450 });
  const values = parse(await readFile(partial, 'utf8'));
  assert.equal(values['OTHER'], '1');
  assert.equal(values['POSTGRES_PORT'], '5450');
  assert.ok(values['POSTGRES_PASSWORD']);
});

test('a port in use is detected', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  assert.equal(await isPortFree(port), false);
  await new Promise((resolve) => server.close(resolve));
  assert.equal(await isPortFree(port), true);
});
