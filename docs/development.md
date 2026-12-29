# Development guide

## Prerequisites

- Node.js 26 or 24 LTS. Node.js 22.13 or later also works and is covered by CI until it reaches end of life in April 2027.
- npm 10 or later.
- Git.

`npm run check` needs no PostgreSQL server or Docker installation. The local database and the [browser tests](browser-tests.md) need Docker, as described in the [database operations guide](database-operations.md).

## Setup

Run every command from the repository root. The commands work in PowerShell and in Linux shells.

```sh
npm ci
npm run check
```

npm 11 may report that Prisma has install scripts not covered by `allowScripts`. This is a notice about npm's script approval feature. Review the listed packages with `npm install-scripts ls` before approving anything.

## Commands

| Command                  | Purpose                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------- |
| `npm run check`          | Run formatting, lint, type and test checks in sequence                                |
| `npm run format`         | Format all supported files with Prettier                                              |
| `npm run format:check`   | Report files that are not formatted                                                   |
| `npm run lint`           | Run ESLint. Warnings fail the command                                                 |
| `npm run lint:fix`       | Apply automatic ESLint fixes                                                          |
| `npm run typecheck`      | Run the `typecheck` script of each workspace that defines one                         |
| `npm test`               | Run the `test` script of each workspace that defines one                              |
| `npm run db:<command>`   | Manage the local database. See [database operations](database-operations.md#commands) |
| `npm run mail:<command>` | Manage the local mail server. See [email](email.md#mailpit)                           |

The [backend guide](backend.md#commands) lists the API commands, the [frontend guide](frontend.md#commands) those of the web app, and the [browser test guide](browser-tests.md) those for tests in browsers. `npm run lint` and `npm run typecheck` need the compiled shared, domain and database packages. `npm run check` builds them first. Otherwise run `npm run build:packages` once after `npm ci`.

To run a command in one workspace, or to add a dependency to it:

```sh
npm test --workspace @nodewatch/db
npm install <package> --save-exact --workspace @nodewatch/api
```

Install dependencies in the workspace that uses them. Keep only repository-wide tools in the root manifest. Commit the root `package-lock.json`. Workspaces do not have lockfiles of their own.

## Environment variables

`npm run db:setup` generates `packages/db/.env` with the database settings. `npm run api:setup` generates `apps/api/.env` with the signing secret for access tokens. `dev:api` runs the API as `development`, and every other way to start it needs an explicit [`NODE_ENV`](backend.md#environment). Other [API settings](backend.md#configuration), including those for [email](email.md#configuration), can be added there. A `.env` file in the repository root is not read. The [database operations guide](database-operations.md#environment-configuration) lists the variables. Git ignores `.env` files. Never commit credentials.

## TypeScript

Extend one preset from `@nodewatch/config` in each workspace:

| Preset                | Use                                                                |
| --------------------- | ------------------------------------------------------------------ |
| `tsconfig/base.json`  | Packages that run in any environment, such as domain and shared    |
| `tsconfig/node.json`  | Node.js processes, such as the worker                              |
| `tsconfig/nest.json`  | The API. Adds decorator metadata for NestJS dependency injection   |
| `tsconfig/react.json` | The web app. Adds browser types, JSX and bundler module resolution |

```json
{
  "extends": "@nodewatch/config/tsconfig/node.json",
  "compilerOptions": { "rootDir": "src", "outDir": "dist" },
  "include": ["src"]
}
```

When a workspace receives its first source file, add its `tsconfig.json` and a `typecheck` script. The root command finds the script automatically.

The presets do not load ambient types implicitly. The Node.js presets list `node`. The web app adds `vite/client`. It has separate projects for the application, `tsconfig.app.json`, and for the Vite configuration, `tsconfig.node.json`.

## Import conventions

- Import another workspace by its package name, such as `@nodewatch/domain`. Do not use relative paths into it or import from its `src` directory.
- All workspaces are ES modules. Outside the web app, relative imports include the `.js` extension.
- Use `import type` for imports used only as types. ESLint exempts classes used in NestJS decorated constructors because injection needs them at run time.
- Follow the [dependency rules](architecture.md#dependency-rules). ESLint rejects imports that cross them.

## Database changes

Never edit an applied migration. Add a new one and review its SQL before applying it.

- **Partial indexes** are declared in `schema.prisma` through the `partialIndexes` preview feature. Keep each `map` name and `where` predicate identical to the migration. Prisma generates `DROP INDEX` for a partial index that is missing from the schema.
- **CHECK constraints** cannot be declared in the schema, and Prisma does not detect a missing or changed one. Write them in the migration SQL and register them in `packages/db/scripts/constraints.mjs`, which `npm run db:verify` uses.

- **Indexes on expressions and `NULLS NOT DISTINCT`** are invisible to Prisma, so do not use them. `npm run db:verify` reports them.

Extend `packages/db/constraint-cases.mjs`, or `asset-cases.mjs` for assets, when a constraint is added. Its tests run in PGlite and in PostgreSQL. The [database design](database.md) explains the existing rules, and the [operations guide](database-operations.md#migrations) lists the steps.

## Continuous integration

- **Database checks** installs with Node.js 22, validates the Prisma schema and runs all tests.
- **Code quality** runs `npm run check` on Linux with Node.js 24 and 26, and on Windows with Node.js 26. It also builds the API and the web app.
- **Browser tests** runs the [browser tests](browser-tests.md) on Linux with Node.js 24, in Chromium for pull requests and in three browsers for the main branch.
- The workflows use `actions/checkout@v7` and `actions/setup-node@v7`, which run on Node.js 24. This is independent of the Node.js version that the project is tested with.
- **PostgreSQL integration** deploys the migrations to a PostgreSQL service container, runs `npm run db:verify` and runs the database integration tests and the API end-to-end tests with Node.js 24.

## Dependency overrides

The root `package.json` overrides two packages that only the Prisma command-line tool uses. Prisma 7.10.1 pins versions with known vulnerabilities:

| Package | Pinned by        | Prisma's version | Override | Reason                                                                                               |
| ------- | ---------------- | ---------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| effect  | `@prisma/config` | 3.20.0           | 3.22.6   | [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw), fixed in 3.22.1            |
| mysql2  | `prisma`         | 3.24.4           | 3.26.1   | [GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9), affects 3.24.6 and earlier |

Review them at every Prisma upgrade. Remove an override when `npm view prisma@<version> dependencies` and `npm view @prisma/config@<version> dependencies` show a fixed version, then run `npm install` and confirm that `npm audit` reports no findings. Do not use `npm audit fix --force`, which installs a different major version of Prisma.

## Tool versions

| Tool         | Version | Reason                                                                                                                      |
| ------------ | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| TypeScript   | 6.0     | typescript-eslint 8 supports versions below 6.1. The NestJS 12 CLI also uses 6.0. Move to TypeScript 7 when both support it |
| Prisma       | 7.10.1  | Supported until June 2028. Prisma 8 replaces the migration history and the client API, so it needs a separate decision      |
| nodemailer   | 10.6    | Version 11 was four days old and changing daily when email was added. It only parses addresses more strictly                |
| react-router | 7       | Version 8 requires Node.js 22.22, but this project supports 22.13 and later                                                 |
| Playwright   | 1.66    | Each version belongs to certain browser versions. After an update, run `npm run test:web:e2e:setup` again                   |
| jsdom        | 29      | Later versions require Node.js 22.22.2                                                                                      |
| @types/node  | 22      | Matches the oldest supported Node.js version, so newer APIs are not used by accident                                        |
