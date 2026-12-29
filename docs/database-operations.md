# Database operations

Nodewatch uses PostgreSQL 17 in a Docker container for local development. Run every command from the repository root. All commands work in PowerShell and in Linux shells unless noted.

## Prerequisites

- **Windows:** Docker Desktop with the WSL 2 backend. Start it before running a `db:` command. Enable "Start Docker Desktop when you sign in" if the database should be available after a reboot.
- **Linux:** Docker Engine with the Compose plugin.

Check the installation with `docker compose version` and `docker info`. `npm run check` does not need Docker.

## Initial setup

```powershell
npm ci
npm run db:up
npm run db:deploy
npm run db:verify
```

`db:up` generates `packages/db/.env` when no credentials exist, starts PostgreSQL and waits until it is healthy. `db:deploy` creates the tables. `db:verify` confirms that the database matches the project.

## Commands

| Command                                | Purpose                                                                                                                |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `npm run db:setup`                     | Generate local credentials if none exist. Existing values are never changed                                            |
| `npm run db:up`                        | Run setup, then create or start the container and wait until it is healthy                                             |
| `npm run db:stop` / `npm run db:start` | Stop or start the existing container                                                                                   |
| `npm run db:restart`                   | Restart the container and wait until it is healthy                                                                     |
| `npm run db:down`                      | Remove the container and network. The data volume is kept. The network stays while [Mailpit](email.md#mailpit) uses it |
| `npm run db:status`                    | Show the container, its health and its port                                                                            |
| `npm run db:logs`                      | Show the last 100 log lines. Add `-- --follow` to keep reading                                                         |
| `npm run db:generate`                  | Generate the Prisma Client source. See [the backend guide](backend.md#database-client)                                 |
| `npm run db:validate`                  | Validate the Prisma schema without connecting                                                                          |
| `npm run db:deploy`                    | Apply pending migrations                                                                                               |
| `npm run db:migrate -- --name <name>`  | Write a new migration from schema changes, without applying it                                                         |
| `npm run db:verify`                    | Check migration status, schema drift and the custom rules                                                              |
| `npm run db:studio`                    | Open Prisma Studio in the browser. Stop it with Ctrl+C                                                                 |
| `npm run db:test:integration`          | Run the integration tests in a disposable container                                                                    |

No command deletes the data volume or resets the database.

## Environment configuration

`packages/db/.env` holds the local settings. Docker Compose, Prisma and the database scripts all read this file. Git ignores it.

| Variable                                | Required                                                                   | Purpose                                                                                                                                 |
| --------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`                     | Yes, unless `NODEWATCH_DATABASE_URL` is set. The container always needs it | Password of the `nodewatch` user                                                                                                        |
| `POSTGRES_PORT`                         | No, 5433 by default                                                        | Port on 127.0.0.1                                                                                                                       |
| `NODEWATCH_DATABASE_URL`                | No                                                                         | Complete connection string for another server. Replaces the values above for Prisma, the API and the scripts, but not for the container |
| `MAILPIT_SMTP_PORT`, `MAILPIT_WEB_PORT` | No, 1025 and 8025 by default                                               | Ports of [Mailpit](email.md#mailpit) on 127.0.0.1                                                                                       |
| `TEST_DATABASE_URL`                     | No                                                                         | Server for the integration tests. Without it, they start their own container                                                            |

The password is stored once. `packages/db/scripts/env.mjs` builds the connection string from it and encodes special characters. If you choose your own password, keep the single quotes around it and do not use a single quote inside it.

Variables set in the shell take precedence over the file. A `DATABASE_URL` in the shell is ignored, because it may belong to another project. Only `NODEWATCH_DATABASE_URL` redirects Nodewatch. A `DATABASE_URL` written in `packages/db/.env` itself is still accepted.

`docker compose config` prints the password. Use `docker compose --env-file packages/db/.env config --quiet` to validate the file.

## Migrations

1. Edit `packages/db/prisma/schema.prisma`.
2. Run `npm run db:migrate -- --name describe_the_change`. Prisma writes the SQL but does not apply it.
3. Review the SQL. Add CHECK constraints and triggers by hand, and make sure that nothing unexpected is dropped.
4. If a custom rule changed, update `packages/db/scripts/constraints.mjs` and the constraint tests.
5. Run `npm run db:deploy`, `npm run db:verify` and `npm run db:test:integration`.

Do not use `prisma db push`. It skips the migration history and the custom SQL. If Prisma suggests a reset, stop and find the cause, because a reset deletes all data.

### Existing workspaces

The migration `20261228064200_workspace_foundation` stops with "Some workspaces do not have exactly one owner" when workspaces existed before owners did. This was possible only by writing to the database directly. The database stays unchanged. Only a person can decide who owns a workspace:

1. List the members with `npm run db:studio` or pgAdmin, and choose one for each workspace.
2. Set `role` of that membership to `OWNER`. The value exists, because the previous migration has added it.
3. Tell Prisma that the failed migration left nothing behind, and deploy again:

   ```powershell
   npx --workspace @nodewatch/db prisma migrate resolve --rolled-back 20261228064200_workspace_foundation
   npm run db:deploy
   ```

The migration also stops when a name is empty, longer than 60 characters or has spaces at the ends. Correct the name and continue with step 3.

### Existing assets

The migration `20261229090000_asset_foundation` stops with "Some asset names" when a name of an asset breaks the new rules. It changes nothing then. Correct the names, and run the two commands of step 3 with the name of this migration. Everything else is converted, see the [asset architecture](assets-architecture.md#migration).

**Before the upgrade**, note which assets are computers and which are network devices. Both become "Other hardware", and the database does not know the difference afterwards. No application could create assets at that time, so this concerns only rows that somebody wrote into the database. Run this query with pgAdmin or `psql`, keep the result, and choose the exact types later. An empty result means that nothing is lost.

```sql
SELECT "workspaceId", id, name, kind
FROM "Asset"
WHERE kind::"AssetKind" IN ('COMPUTER', 'NETWORK_DEVICE')
ORDER BY "workspaceId", name, id;
```

The IDs stay the same, so the result still fits after the upgrade.

## Integrity verification

Prisma detects drift in tables, columns, keys and indexes, but not in CHECK constraints, triggers, indexes on expressions and `NULLS NOT DISTINCT`. `npm run db:verify` therefore runs three checks:

1. `prisma migrate status` finds pending or failed migrations.
2. `prisma migrate diff` compares the database with the Prisma schema.
3. `scripts/verify.mjs` compares every CHECK constraint, trigger and special index (partial, on an expression, `NULLS NOT DISTINCT`) with the expected definition, then tries to violate each rule.

The last step inserts temporary rows in one transaction and always rolls it back, so it is safe on a database with data. A CHECK constraint, partial index or trigger that is not listed in `scripts/constraints.mjs` is reported as well.

The expected definitions use the text that PostgreSQL 17 prints. A new major version may print them differently.

## Tests

- `npm test` runs the constraint tests in PGlite, without Docker.
- `npm run db:test:integration` runs migrations, verification and the same constraint tests on PostgreSQL. It starts a container with in-memory storage on a random port and removes it afterwards.

The integration tests never read the development configuration or `packages/db/.env`. When `TEST_DATABASE_URL` is set, they create databases named `nodewatch_test_<random>` on that server and drop only those.

## Connecting with pgAdmin

Register a server with these values:

| Field                | Value                                                           |
| -------------------- | --------------------------------------------------------------- |
| Host name            | `127.0.0.1`                                                     |
| Port                 | `POSTGRES_PORT` from `packages/db/.env`                         |
| Maintenance database | `nodewatch`                                                     |
| Username             | `nodewatch`                                                     |
| Password             | `POSTGRES_PASSWORD` from `packages/db/.env`, without the quotes |

If pgAdmin runs in a container, use the host name `host.docker.internal`. Use pgAdmin to read and edit rows. Change the structure only through migrations.

For a terminal session that needs no password, run `docker exec -it nodewatch-postgres-1 psql -U nodewatch nodewatch`.

## Persistence

Data is stored in the Docker volume `nodewatch-postgres-data`. It survives restarts, `db:stop`, `db:down` and image updates within PostgreSQL 17. The container restarts with Docker unless it was stopped explicitly.

Only removing the volume deletes the data, for example with `docker compose down --volumes`, `docker volume rm` or `docker volume prune --all`. Create a backup first.

A new major version of PostgreSQL cannot read the existing volume. Back up, start the new version with a new volume and restore.

## Backup and restore

The dump is written inside the container and copied out. Do not redirect `pg_dump` output with `>` in Windows PowerShell 5.1, because it corrupts binary files. Git ignores `*.dump` files.

```powershell
docker exec nodewatch-postgres-1 pg_dump --username nodewatch --format custom --file /tmp/nodewatch.dump nodewatch
docker cp nodewatch-postgres-1:/tmp/nodewatch.dump ./nodewatch.dump
```

Restore into a new database and inspect it before replacing anything:

```powershell
docker cp ./nodewatch.dump nodewatch-postgres-1:/tmp/restore.dump
docker exec nodewatch-postgres-1 createdb --username nodewatch nodewatch_restore
docker exec nodewatch-postgres-1 pg_restore --username nodewatch --dbname nodewatch_restore --exit-on-error /tmp/restore.dump
docker exec nodewatch-postgres-1 psql --username nodewatch --dbname nodewatch_restore --command "\dt"
```

To use the restored copy, close all connections and swap the names. The previous database is kept as `nodewatch_old`:

```powershell
docker exec nodewatch-postgres-1 psql --username nodewatch --dbname postgres --command "ALTER DATABASE nodewatch RENAME TO nodewatch_old"
docker exec nodewatch-postgres-1 psql --username nodewatch --dbname postgres --command "ALTER DATABASE nodewatch_restore RENAME TO nodewatch"
npm run db:verify
```

Dumps contain all application data. Store them as carefully as the database. These steps cover local development, not production backups.

## Troubleshooting

### The port is already in use

`db:setup` picks the first free port from 5433 to 5499 when it creates the file. If another program takes the port later, `db:up` reports `port is already allocated` or `ports are not available`. Find the owner:

```powershell
Get-NetTCPConnection -LocalPort 5433 -State Listen | Select-Object OwningProcess
docker ps --format "{{.Names}}: {{.Ports}}"
```

On Linux, use `ss -ltnp`. Then change `POSTGRES_PORT` in `packages/db/.env` and run `npm run db:up`. The data is not affected.

### Connection failures

| Symptom                                     | Cause and solution                                                                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `failed to connect to the docker API`       | Docker is not running. Start Docker Desktop                                                    |
| `ECONNREFUSED` or `P1001`                   | The container is stopped or uses another port. Run `npm run db:status`, then `npm run db:up`   |
| `password authentication failed` or `P1000` | See below                                                                                      |
| `No database is configured`                 | Run `npm run db:setup`                                                                         |
| Commands reach the wrong database           | `NODEWATCH_DATABASE_URL` is set in the shell, or a URL is set in `packages/db/.env`. Remove it |
| The container is unhealthy                  | Read `npm run db:logs`                                                                         |

PostgreSQL reads `POSTGRES_PASSWORD` only when it creates the volume. If the file is regenerated or edited later, the passwords no longer match. Restore the previous value, or set the password from the file with this command, which asks for it without displaying it:

```powershell
docker exec -it nodewatch-postgres-1 psql --username nodewatch --command "\password nodewatch"
```
