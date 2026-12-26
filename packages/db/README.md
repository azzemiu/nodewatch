# @nodewatch/db

The Prisma schema, SQL migrations and constraint tests. The [database design](../../docs/database.md) explains the model.

- `prisma/schema.prisma` defines eight models, scoped by workspace.
- `prisma/migrations/` holds the SQL. It includes checks and partial unique indexes that the Prisma schema cannot express. Do not edit applied migrations.
- `constraints.test.mjs` runs the initial migration in PGlite and tests the constraints.

A generated Prisma client is not part of this package yet. It will be added with the API.

Run `npm test`, `npm run db:validate` and `npm run db:deploy` from the repository root. Copy `.env.example` to `.env` in this directory, or set `DATABASE_URL` in the shell.
