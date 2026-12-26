import { config } from 'dotenv';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 does not load .env files. Variables already set in the shell take precedence.
config({ path: new URL('.env', import.meta.url), quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env('DATABASE_URL') },
});
