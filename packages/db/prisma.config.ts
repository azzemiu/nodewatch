import { defineConfig } from 'prisma/config';
import { loadDatabaseUrl } from './scripts/env.mjs';

// Generating the client needs no database, so it must work before one is configured.
const isGenerate = process.argv.includes('generate');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  ...(isGenerate ? {} : { datasource: { url: loadDatabaseUrl() } }),
});
