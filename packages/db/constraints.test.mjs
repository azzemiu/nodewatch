import { readFile } from 'node:fs/promises';
import { after, before, describe } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { defineConstraintTests } from './constraint-cases.mjs';

describe('constraints on PGlite', () => {
  const db = new PGlite();

  before(async () => {
    const migration = new URL('./prisma/migrations/0001_initial/migration.sql', import.meta.url);
    await db.exec(await readFile(migration, 'utf8'));
  });
  after(() => db.close());

  defineConstraintTests(db);
});
