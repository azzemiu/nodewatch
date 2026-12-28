# @nodewatch/db

The Prisma schema, SQL migrations and constraint tests. The [database design](../../docs/database.md) explains the model.

- `prisma/schema.prisma` defines the operational models, scoped by workspace, and the global account and session models. It also declares the partial unique indexes.
- `prisma.config.ts` sets the schema, migration and database locations.
- `prisma/migrations/` holds the SQL. It includes CHECK constraints and triggers that the Prisma schema cannot express. Do not edit applied migrations.
- `constraints.test.mjs` runs the constraint tests from `constraint-cases.mjs` in PGlite. `integration.test.mjs` runs them on PostgreSQL, together with migration and verification tests.
- `scripts/` holds the environment setup and the integrity verification.

`src/` is the public interface for applications. `npm run build:db` generates the Prisma Client into `src/generated/prisma` and compiles everything to `dist/`. Git ignores both. The [backend guide](../../docs/backend.md#database-client) describes the exports.

Run the `db:` commands from the repository root. The [database operations guide](../../docs/database-operations.md) describes them.
