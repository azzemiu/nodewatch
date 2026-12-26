import { defineConfig } from 'prisma/config';
import { loadDatabaseUrl } from './scripts/env.mjs';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: loadDatabaseUrl() },
});
