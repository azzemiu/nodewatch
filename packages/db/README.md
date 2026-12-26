# @nodewatch/db

The Prisma schema, SQL migrations and constraint tests. The [database design](../../docs/database.md) explains the model.

- `prisma/schema.prisma` defines eight models, scoped by workspace, and declares the partial unique indexes.
- `prisma.config.ts` sets the schema, migration and database locations.
- `prisma/migrations/` holds the SQL. It includes CHECK constraints that the Prisma schema cannot express. Do not edit applied migrations.
- `constraints.test.mjs` runs the constraint tests from `constraint-cases.mjs` in PGlite. `integration.test.mjs` runs them on PostgreSQL, together with migration and verification tests.
- `scripts/` holds the environment setup and the integrity verification.

A Prisma client is not part of this package yet. The schema already names its output directory, `generated/prisma`, which Git ignores. The client and the PostgreSQL driver adapter will be added with the API.

Run the `db:` commands from the repository root. The [database operations guide](../../docs/database-operations.md) describes them.
