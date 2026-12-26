# Development guide

## Prerequisites

- Node.js 26 or 24 LTS. Node.js 22.13 or later also works and is covered by CI until it reaches end of life in April 2027.
- npm 10 or later.
- Git.

No PostgreSQL server or Docker installation is needed for the current checks. A PostgreSQL database is needed only to deploy migrations.

## Setup

Run every command from the repository root. The commands work in PowerShell and in Linux shells.

```sh
npm ci
npm run check
```

npm 11 may report that Prisma has install scripts not covered by `allowScripts`. This is a notice about npm's script approval feature. Review the listed packages with `npm install-scripts ls` before approving anything.

## Commands

| Command                | Purpose                                                                  |
| ---------------------- | ------------------------------------------------------------------------ |
| `npm run check`        | Run formatting, lint, type and test checks in sequence                   |
| `npm run format`       | Format all supported files with Prettier                                 |
| `npm run format:check` | Report files that are not formatted                                      |
| `npm run lint`         | Run ESLint. Warnings fail the command                                    |
| `npm run lint:fix`     | Apply automatic ESLint fixes                                             |
| `npm run typecheck`    | Run the `typecheck` script of each workspace that defines one            |
| `npm test`             | Run the `test` script of each workspace that defines one                 |
| `npm run db:validate`  | Validate the Prisma schema. Requires `DATABASE_URL` but does not connect |
| `npm run db:deploy`    | Apply pending migrations to the database in `DATABASE_URL`               |

There are no `dev`, `build` or `start` commands because no application exists yet. Each application adds its own scripts in the phase that implements it.

To run a command in one workspace, or to add a dependency to it:

```sh
npm test --workspace @nodewatch/db
npm install <package> --save-exact --workspace @nodewatch/api
```

Install dependencies in the workspace that uses them. Keep only repository-wide tools in the root manifest. Commit the root `package-lock.json`. Workspaces do not have lockfiles of their own.

## Environment variables

`DATABASE_URL` is the only variable in use. Set it in the shell or copy `packages/db/.env.example` to `packages/db/.env`. The database commands run inside `packages/db`, so Prisma does not read a `.env` file from the repository root.

```powershell
$env:DATABASE_URL = "postgresql://localhost/nodewatch"
npm run db:validate
```

```sh
DATABASE_URL=postgresql://localhost/nodewatch npm run db:validate
```

Git ignores `.env` files. Never commit credentials.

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

The presets do not load ambient types implicitly. The Node.js presets list `node`. The web app should add `vite/client` to `types`.

## Import conventions

- Import another workspace by its package name, such as `@nodewatch/domain`. Do not use relative paths into it or import from its `src` directory.
- All workspaces are ES modules. Outside the web app, relative imports include the `.js` extension.
- Use `import type` for imports used only as types. ESLint exempts classes used in NestJS decorated constructors because injection needs them at run time.
- Follow the [dependency rules](architecture.md#dependency-rules). ESLint rejects imports that cross them.

## Database changes

Never edit an applied migration. Add a new one and review its SQL for the custom checks and partial indexes, which Prisma cannot represent. Extend `packages/db/constraints.test.mjs` when a constraint is added. The [database design](database.md) explains the existing rules.

## Continuous integration

- **Database checks** installs with Node.js 22, validates the Prisma schema and runs all tests.
- **Code quality** runs `npm run check` on Linux with Node.js 24 and 26, and on Windows with Node.js 26.

## Tool versions

| Tool        | Version | Reason                                                                                                                      |
| ----------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| TypeScript  | 6.0     | typescript-eslint 8 supports versions below 6.1. The NestJS 12 CLI also uses 6.0. Move to TypeScript 7 when both support it |
| Prisma      | 6.19    | Retained from the initial database design. Prisma 8 is a separate major upgrade                                             |
| @types/node | 22      | Matches the oldest supported Node.js version, so newer APIs are not used by accident                                        |
