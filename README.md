# Nodewatch

Infrastructure monitoring, incident response and team tasks in one workspace.

Nodewatch is designed for IT teams that maintain services and equipment. When a service goes down, the team should see one incident, who owns the response, and what restored service last time. Engineers can also plan maintenance without reporting an outage.

**Status** — Database design, executable constraints, the monorepo foundation and a local PostgreSQL environment are implemented. The NestJS API provides registration, email verification, sign-in, session management and password recovery, and manages workspaces with their members, roles, owners and invitations, and their assets. Monitoring is not available yet. The web app has its technical foundation, a design system, session management, a landing page with interactive demonstrations, a system status page, pages for registration, email verification, sign-in and password recovery, and the frame of the application, in which users create workspaces, switch between them, manage members and invitations, change the settings, transfer, delete and restore a workspace, and manage their account. It has no pages for assets, incidents or tasks yet. The monitoring worker is planned.

## Objectives

- Show the state of services and equipment in one place.
- Turn a confirmed outage into one incident with one owner.
- Keep the evidence of how a service was restored.
- Track planned maintenance and incident work on the same board.
- Isolate the data of each team in its own workspace.

## Technology stack

| Area           | Technology                                   | Status                                                       |
| -------------- | -------------------------------------------- | ------------------------------------------------------------ |
| Database       | PostgreSQL, Prisma                           | Schema and migrations implemented                            |
| Tooling        | npm workspaces, TypeScript, ESLint, Prettier | Implemented                                                  |
| Web            | React, Vite, Tailwind CSS, TanStack Query    | Public and account pages, workspaces and members implemented |
| API            | NestJS, REST                                 | Authentication and workspaces implemented, WebSocket planned |
| Monitoring     | TypeScript worker                            | Planned                                                      |
| Infrastructure | Docker Compose                               | Local PostgreSQL and Mailpit implemented                     |
| Host agents    | Python                                       | Planned, after the MVP                                       |

Nodewatch is a modular monolith. Redis, RabbitMQ and AI services are not in use and will be considered only when a measured need appears.

## Repository structure

```text
apps/
  web/        React application (landing page, account, workspaces, members and settings)
  api/        NestJS API (authentication and workspaces)
  worker/     Monitoring worker (planned)
packages/
  db/         Prisma schema, migrations, database client and tests
  domain/     Business rules (permissions of workspace roles)
  shared/     Contracts shared by web, API and worker
  config/     Shared TypeScript and ESLint configuration
tests/
  browser/    End-to-end tests in real browsers
agents/
  python/     Host monitoring agents (planned)
infra/
  docker/     Supporting files for local services (planned)
compose.yaml  Local PostgreSQL and Mailpit services
docs/         Architecture, database, development and roadmap
```

## Prerequisites

- Node.js 24 or 26 LTS. Version 22.13 or later also works.
- npm 10 or later
- Docker Desktop, or Docker Engine with Compose, for the local database and the browser tests

## Installation

Run from the repository root in PowerShell or a Linux shell.

```sh
npm ci
npm run check
```

The database tests load the SQL migrations into a disposable PostgreSQL database using PGlite. These tests need no local server, credentials or Docker installation. They check workspace references, repeated checks, incident uniqueness and recovery evidence.

## Commands

| Command                                     | Purpose                                                      |
| ------------------------------------------- | ------------------------------------------------------------ |
| `npm run check`                             | Run all formatting, lint, type and test checks               |
| `npm test`                                  | Run the tests of every workspace                             |
| `npm run lint` / `npm run lint:fix`         | Check or fix lint problems                                   |
| `npm run format` / `npm run format:check`   | Write or check formatting                                    |
| `npm run typecheck`                         | Check types in every workspace that has a TypeScript project |
| `npm run dev:api`                           | Start the API in watch mode                                  |
| `npm run build:api` / `npm run start:api`   | Build and start the API                                      |
| `npm run dev:web`                           | Start the web app                                            |
| `npm run build:web` / `npm run preview:web` | Build the web app and serve the result                       |
| `npm run test:web`                          | Test the web app                                             |
| `npm run test:web:e2e`                      | Test the web app and API together in a browser               |
| `npm run test:api` / `npm run test:api:e2e` | Test the API without or with PostgreSQL                      |
| `npm run db:up` / `npm run db:down`         | Start or remove the local PostgreSQL container. Data is kept |
| `npm run mail:up` / `npm run mail:stop`     | Start or stop Mailpit, which receives development email      |
| `npm run db:deploy`                         | Apply migrations                                             |
| `npm run db:verify`                         | Check for drift and test the custom database rules           |
| `npm run db:test:integration`               | Run the integration tests in a disposable container          |

To start the local database:

```sh
npm run db:up
npm run db:deploy
npm run db:verify
```

To start the API at `http://localhost:3000/api/v1`, with documentation at `http://localhost:3000/docs`:

```sh
npm run mail:up
npm run dev:api
```

To start the web app at `http://localhost:5173`, run this in a second terminal:

```sh
npm run dev:web
```

The messages that the API sends appear at `http://localhost:8025`. The [email guide](docs/email.md) describes them.

`npm run start:api` starts the compiled API and needs an explicit [`NODE_ENV`](docs/backend.md#environment).

`db:up` generates a local password in `packages/db/.env`, which Git ignores. [Database operations](docs/database-operations.md) covers all commands, pgAdmin, backups and troubleshooting.

## Project guide

- [Development guide](docs/development.md)
- [Workspaces and roles](docs/workspaces.md)
- [Workspace architecture](docs/workspace-architecture.md)
- [Asset architecture](docs/assets-architecture.md), with its database, rules and API implemented and its pages planned
- [Architecture and incident flow](docs/architecture.md)
- [Backend](docs/backend.md)
- [Frontend](docs/frontend.md)
- [Frontend authentication](docs/frontend-authentication.md)
- [Application](docs/application.md)
- [Members and invitations](docs/members-and-invitations.md)
- [Settings, ownership and recovery](docs/settings.md)
- [Browser tests](docs/browser-tests.md)
- [Design system](docs/design-system.md)
- [Branding](docs/branding.md)
- [Design references](docs/design-references.md)
- [Landing page](docs/landing-page.md)
- [Authentication](docs/authentication.md)
- [Email](docs/email.md)
- [Database design](docs/database.md)
- [Database operations](docs/database-operations.md)
- [Technical debt](docs/technical-debt.md)
- [Prisma schema](packages/db/prisma/schema.prisma)
- [Migrations](packages/db/prisma/migrations)

## Roadmap

1. Web app with the equipment registry and Kanban board
2. Scheduled HTTP checks
3. Incident creation, ownership, notifications and confirmed recovery
4. Live overview

The [roadmap](docs/roadmap.md) describes completed and planned work in more detail.

All product text, code and project documentation use English.
