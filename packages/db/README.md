# @nodewatch/db

The Prisma schema, SQL migrations and constraint tests. The [database design](../../docs/database.md) explains the model.

- `prisma/schema.prisma` defines eight models, scoped by workspace, and declares the partial unique indexes.
- `prisma.config.ts` sets the schema, migration and database locations, and loads `.env`.
- `prisma/migrations/` holds the SQL. It includes CHECK constraints that the Prisma schema cannot express. Do not edit applied migrations.
- `constraints.test.mjs` runs the initial migration in PGlite and tests the constraints.

A Prisma client is not part of this package yet. The schema already names its output directory, `generated/prisma`, which Git ignores. The client and the PostgreSQL driver adapter will be added with the API.

Run `npm test`, `npm run db:validate` and `npm run db:deploy` from the repository root. Copy `.env.example` to `.env` in this directory, or set `DATABASE_URL` in the shell.
