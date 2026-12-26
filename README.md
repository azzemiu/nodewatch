# Nodewatch

Infrastructure monitoring, incident response and team tasks in one workspace.

Nodewatch is designed for IT teams that maintain services and equipment. When a service goes down, the team should see one incident, who owns the response, and what restored service last time. Engineers can also plan maintenance without reporting an outage.

**Status** — Database design, executable constraints and the monorepo foundation are implemented. The web app, NestJS API and monitoring worker are planned. There is no application to run yet.

## Objectives

- Show the state of services and equipment in one place.
- Turn a confirmed outage into one incident with one owner.
- Keep the evidence of how a service was restored.
- Track planned maintenance and incident work on the same board.
- Isolate the data of each team in its own workspace.

## Technology stack

| Area           | Technology                                   | Status                           |
| -------------- | -------------------------------------------- | -------------------------------- |
| Database       | PostgreSQL, Prisma                           | Schema and migration implemented |
| Tooling        | npm workspaces, TypeScript, ESLint, Prettier | Implemented                      |
| Web            | React, Vite, TypeScript                      | Planned                          |
| API            | NestJS, REST, WebSocket                      | Planned                          |
| Monitoring     | TypeScript worker                            | Planned                          |
| Infrastructure | Docker Compose                               | Planned                          |
| Host agents    | Python                                       | Planned, after the MVP           |

Nodewatch is a modular monolith. Redis, RabbitMQ and AI services are not in use and will be considered only when a measured need appears.

## Repository structure

```text
apps/
  web/        React application (planned)
  api/        NestJS API (planned)
  worker/     Monitoring worker (planned)
packages/
  db/         Prisma schema, migrations and constraint tests
  domain/     Business rules (planned)
  shared/     Contracts shared by web, API and worker (planned)
  config/     Shared TypeScript and ESLint configuration
agents/
  python/     Host monitoring agents (planned)
infra/
  docker/     Local services (planned)
docs/         Architecture, database, development and roadmap
```

## Prerequisites

- Node.js 24 or 26 LTS. Version 22.13 or later also works.
- npm 10 or later

## Installation

Run from the repository root in PowerShell or a Linux shell.

```sh
npm ci
npm run check
```

The database tests load the initial SQL migration into a disposable PostgreSQL database using PGlite. No local server, credentials or Docker installation is needed. They check workspace references, repeated checks, incident uniqueness and recovery evidence.

## Commands

| Command                                   | Purpose                                                      |
| ----------------------------------------- | ------------------------------------------------------------ |
| `npm run check`                           | Run all formatting, lint, type and test checks               |
| `npm test`                                | Run the tests of every workspace                             |
| `npm run lint` / `npm run lint:fix`       | Check or fix lint problems                                   |
| `npm run format` / `npm run format:check` | Write or check formatting                                    |
| `npm run typecheck`                       | Check types in every workspace that has a TypeScript project |
| `npm run db:validate`                     | Validate the Prisma schema                                   |
| `npm run db:deploy`                       | Apply migrations to the configured database                  |

The database commands read `DATABASE_URL` from the shell or from `packages/db/.env`. To validate the Prisma schema in PowerShell, use a local placeholder URL. Validation does not connect to that database.

```powershell
$env:DATABASE_URL = "postgresql://localhost/nodewatch"
npm run db:validate
```

For an actual deployment, set DATABASE_URL to a dedicated empty PostgreSQL development database and run `npm run db:deploy`. Use migrations to preserve the custom SQL constraints. Never commit credentials.

## Project guide

- [Development guide](docs/development.md)
- [Workspaces and roles](docs/workspaces.md)
- [Architecture and incident flow](docs/architecture.md)
- [Database design](docs/database.md)
- [Prisma schema](packages/db/prisma/schema.prisma)
- [Migration](packages/db/prisma/migrations/0001_initial/migration.sql)

## Roadmap

1. API with sign-in, workspaces and membership checks
2. Web app with the workspace switcher, equipment registry and Kanban board
3. Scheduled HTTP checks
4. Incident creation, ownership, notifications and confirmed recovery
5. Live overview

The [roadmap](docs/roadmap.md) describes completed and planned work in more detail.

All product text, code and project documentation use English.
