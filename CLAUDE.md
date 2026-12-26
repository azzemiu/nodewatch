# Nodewatch

Unified IT infrastructure monitoring, incident, asset and task management. Development is incremental. Check `docs/roadmap.md` for what is implemented before assuming a feature exists.

## Architecture

A modular monolith in an npm workspaces monorepo. The API and worker are two entry points that share domain rules and one PostgreSQL database. A workspace is the tenant boundary.

| Workspace         | Responsibility                                                       |
| ----------------- | -------------------------------------------------------------------- |
| `apps/web`        | React UI. Reaches data only through the API                          |
| `apps/api`        | NestJS REST and WebSocket API, authentication and access control     |
| `apps/worker`     | Scheduled checks and stale-result detection                          |
| `packages/domain` | Business rules, independent of frameworks and persistence            |
| `packages/shared` | Contracts used by web, API and worker. Depends on no other workspace |
| `packages/db`     | Prisma schema, SQL migrations, integrity checks and tests            |
| `packages/config` | TypeScript presets, ESLint rules and import boundaries               |
| `agents/python`   | Future host agents. Not an npm workspace                             |
| `infra/docker`    | Future supporting files. The PostgreSQL service is in `compose.yaml` |

Details: `docs/architecture.md`, `docs/workspaces.md` (roles and tenancy), `docs/database.md`, `docs/database-operations.md`, `docs/development.md` (setup and conventions).

## Commands

Run from the repository root.

- `npm run check` runs formatting, lint, types and tests. Run it before reporting work as complete.
- `npm run format` and `npm run lint:fix` fix most style problems.
- `npm run db:up` starts the local PostgreSQL container and `npm run db:deploy` applies migrations. See `docs/database-operations.md`.
- `npm run db:verify` checks drift and the custom rules. `npm run db:test:integration` runs tests in a disposable container. Run both after database changes.

## Language

- All user interface text must be in English.
- All code, documentation, comments, error messages and identifiers must be in English.

## Scope and workflow

- Inspect existing code before implementing changes.
- Keep changes scoped to the requested development phase. Do not implement future phases prematurely.
- Do not duplicate existing functionality or introduce unnecessary abstractions.
- Keep documentation synchronized with implemented changes. Never describe planned features as existing.
- Do not automatically commit or push changes.
- Do not modify Git author configuration.
- Do not discard unrelated user changes.

## Code

- Follow modular architecture principles and the import boundaries enforced by ESLint.
- Use strict TypeScript. Avoid unnecessary use of `any`. Do not suppress errors to make a check pass.
- Keep business logic separate from controllers. Rules belong in `packages/domain`.
- Add tests for important business logic.
- Scripts must work on both Windows and Linux.
- Do not hardcode credentials or secrets.

## Tenancy and database

- Preserve workspace-level tenant isolation. Scope every operational query by `workspaceId` and verify membership and role on the server. Never trust a role or workspace sent by a client without checking it.
- New operational tables include `workspaceId` and use composite foreign keys.
- Preserve existing database migrations. Never modify applied migrations without explicit approval; add a new one.
- Preserve the custom SQL checks, which are not visible in the Prisma schema. Keep the partial index declarations in `schema.prisma` identical to the migration, or Prisma will generate `DROP INDEX`.
- Stay on Prisma 7 unless an upgrade is requested. The dependency overrides in `package.json` are explained in `docs/development.md`.
- Register new CHECK constraints and partial indexes in `packages/db/scripts/constraints.mjs`.
- Create migrations with `npm run db:migrate`, review the SQL, then run `npm run db:deploy`. Never use `prisma db push`.
- Avoid destructive database operations. Never remove the `nodewatch-postgres-data` volume or reset the development database. Tests must use their own databases.
- Other projects run in Docker on developer machines. Touch only `nodewatch` resources.
- Never print `packages/db/.env`, connection strings or the output of `docker compose config`.
