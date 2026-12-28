import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Controller, Post } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import { DatabaseService } from '../../src/database/database.service.js';
import { Public } from '../../src/modules/auth/decorators/public.decorator.js';
import { readJson } from '../support.js';
import { db, person, running, startFixtures, stopFixtures } from '../workspace-fixtures.js';

let attempts = 0;

/** Ends the transaction as PostgreSQL does when it cannot serialize it. */
async function collide(tx: DatabaseTransaction): Promise<void> {
  attempts++;
  await tx.$executeRawUnsafe(
    `DO $$ BEGIN RAISE EXCEPTION 'secret detail' USING ERRCODE = '40001'; END $$`,
  );
}

@Public()
@Controller('conflicts')
class ConflictController {
  constructor(private readonly database: DatabaseService) {}

  @Post()
  collide(): Promise<void> {
    return this.database.transaction(collide);
  }
}

before(() => startFixtures([ConflictController]));
after(stopFixtures);

test('two transactions that block each other are both completed', async () => {
  const database = running.app.get(DatabaseService);
  const [a, b] = [await person(), await person()];
  const runs = [0, 0];
  let arrived = 0;
  let release: () => void = () => undefined;
  const bothHoldOneRow = new Promise<void>((resolve) => {
    release = resolve;
  });
  const rename = (index: 0 | 1, first: string, second: string) =>
    database.transaction(async (tx) => {
      runs[index] = (runs[index] ?? 0) + 1;
      const append = (id: string) =>
        tx.$executeRaw`UPDATE "User" SET "lastName" = "lastName" || ${String(index)} WHERE id = ${id}::uuid`;
      await append(first);
      if (++arrived === 2) release();
      await bothHoldOneRow;
      await append(second);
    });
  await Promise.all([rename(0, a.id, b.id), rename(1, b.id, a.id)]);

  assert.deepEqual([...runs].sort(), [1, 2], 'PostgreSQL ended one of them, which ran again');
  for (const { id } of [a, b]) {
    const { lastName } = await db.user.findUniqueOrThrow({ where: { id } });
    // Each change exists once, in spite of the repetition.
    assert.match(lastName, /^Morgan(01|10)$/);
  }
});

test('a conflict that does not end gives a clear answer without details', async () => {
  attempts = 0;
  const response = await fetch(`${running.baseUrl}/api/v1/conflicts`, { method: 'POST' });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('retry-after'), '1');
  const body = await readJson(response);
  assert.equal(body['code'], 'DATABASE_CONFLICT');
  assert.doesNotMatch(JSON.stringify(body), /secret|40001|DO \$\$/);
  assert.equal(attempts, 3);
});

test('other errors are not repeated', async () => {
  let runs = 0;
  await assert.rejects(
    running.app.get(DatabaseService).transaction(async (tx) => {
      runs++;
      await tx.$executeRaw`SELECT 1 / 0`;
    }),
  );
  assert.equal(runs, 1);
});
