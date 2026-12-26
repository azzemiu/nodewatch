import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const SCRIPT = fileURLToPath(new URL('../../../../scripts/setup-env.mjs', import.meta.url));

test('setup generates a signing secret once, keeps other settings and prints no secret', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nodewatch-api-'));
  try {
    const file = join(directory, '.env');
    await writeFile(file, 'API_PORT=4000');
    const { stdout } = await promisify(execFile)(process.execPath, [SCRIPT, file]);
    const content = await readFile(file, 'utf8');
    const secret = /^API_PORT=4000\nAUTH_JWT_SECRET=([\w-]{64})\n$/.exec(content)?.[1];
    assert.ok(secret);
    assert.ok(!stdout.includes(secret));

    await promisify(execFile)(process.execPath, [SCRIPT, file]);
    assert.equal(await readFile(file, 'utf8'), content);
  } finally {
    await rm(directory, { recursive: true });
  }
});
