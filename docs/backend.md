# Backend

The API is a NestJS 12 application in `apps/api`. It provides the technical foundation: configuration, database access, error handling, logging, health checks and documentation, as well as [authentication](authentication.md). It has no workspace or monitoring endpoints and no WebSocket support yet.

## Quick start

```powershell
npm ci
npm run db:up
npm run db:deploy
npm run mail:up
npm run dev:api
```

The API then answers at `http://localhost:3000/api/v1/health`, and its documentation is at `http://localhost:3000/docs`. `dev:api` generates the only required setting, a signing secret, in `apps/api/.env`. [Mailpit](email.md) shows the messages that the API sends at `http://localhost:8025`. The API also works without it.

## Commands

| Command                | Purpose                                                                   |
| ---------------------- | ------------------------------------------------------------------------- |
| `npm run dev:api`      | Start the API and restart it when a file in `apps/api/src` changes        |
| `npm run api:setup`    | Generate the signing secret, unless there is one. `dev:api` runs it       |
| `npm run build:api`    | Generate the database client and compile the database package and the API |
| `npm run start:api`    | Start the compiled API. Run `build:api` first                             |
| `npm run test:api`     | Run the tests that need no database or Docker                             |
| `npm run test:api:e2e` | Run the tests on a disposable PostgreSQL container                        |
| `npm run db:generate`  | Generate the Prisma Client source only                                    |

After a change in `packages/db`, restart `dev:api`. It builds that package once at startup.

## Structure

```text
apps/api/src/
  main.ts          Loads the configuration, starts listening, handles startup errors
  app.ts           Builds the application: middleware, versioning, validation, errors
  app.module.ts    Lists the modules
  config/          Validates environment variables into AppConfig
  database/        Owns the database client and its connections
  common/
    background/    Work that continues after the response
    errors/        ApiException, the exception filter and the error response
    logging/       Request IDs, request records and the log format
    validation/    Global validation of request data
    openapi/       Swagger setup
  modules/
    auth/          Accounts, sessions and the guard that protects all endpoints
    mail/          SMTP transport and message templates
    users/         Account storage
    health/        Liveness and readiness endpoints
```

Each feature gets a directory in `modules/` with its module, controller, DTOs and services. Controllers translate between HTTP and services. Business rules belong in `packages/domain`. `ConfigModule` and `DatabaseModule` are global, so features can inject `AppConfig` and `DatabaseService` without importing a module.

## Configuration

Defaults suit local development, except for `AUTH_JWT_SECRET`, which `npm run api:setup` generates. Change settings in `apps/api/.env` or in the shell, which takes precedence. `apps/api/.env.example` lists them all, and the [authentication guide](authentication.md#configuration) describes those that start with `AUTH_`. The [email guide](email.md#configuration) describes `APP_URL`, `MAIL_*` and the lifetimes of links. The API validates everything at startup. It lists all invalid settings by name, without their values, and stops.

| Variable                         | Default                                  | Purpose                                                                                                  |
| -------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                       | `development`                            | `development`, `test` or `production`                                                                    |
| `API_HOST`                       | `127.0.0.1`                              | Address to listen on. Use `0.0.0.0` inside a container                                                   |
| `API_PORT`                       | `3000`                                   | Port to listen on                                                                                        |
| `API_TRUSTED_PROXY_HOPS`         | `0`                                      | Number of reverse proxies in front of the API. [Rate limits](authentication.md#rate-limits) depend on it |
| `API_PREFIX`                     | `api`                                    | First part of every API path                                                                             |
| `CORS_ORIGIN`                    | `http://localhost:5173`                  | Trusted browser origins, separated by commas. Required in production. A wildcard is rejected             |
| `LOG_LEVEL`                      | `debug` in development, otherwise `info` | `fatal`, `error`, `warn`, `info`, `debug` or `verbose`                                                   |
| `SWAGGER_ENABLED`                | `true` in development, otherwise `false` | Serve the documentation                                                                                  |
| `DATABASE_POOL_MAX`              | `10`                                     | Largest number of connections per process                                                                |
| `DATABASE_CONNECTION_TIMEOUT_MS` | `5000`                                   | Time to wait for a connection                                                                            |
| `DATABASE_IDLE_TIMEOUT_MS`       | `30000`                                  | Time after which an unused connection is closed                                                          |
| `DATABASE_STATEMENT_TIMEOUT_MS`  | `15000`                                  | Time after which PostgreSQL cancels a statement                                                          |

Set `NODE_ENV=production` in every deployment. Without it, the API uses development defaults, which include the public documentation.

### Database connection

The API has no database credentials of its own. `@nodewatch/db/env` reads them from `packages/db/.env`, as the Prisma commands do. To use another server, set `NODEWATCH_DATABASE_URL`.

A `DATABASE_URL` in the shell is ignored, because it may belong to another project. The API logs the host, port and database name at startup, so the target is always visible.

## Database client

`packages/db` contains everything specific to Prisma. Applications import only its public interface:

| Export                  | Content                                                                        |
| ----------------------- | ------------------------------------------------------------------------------ |
| `@nodewatch/db`         | `createDatabaseClient`, its types, and functions that classify database errors |
| `@nodewatch/db/env`     | The connection string for the current environment                              |
| `@nodewatch/db/testing` | `TestServer`, which provides disposable databases for tests                    |

ESLint rejects imports of `@prisma/*` and `pg` in the applications.

The generated client is written to `packages/db/src/generated/prisma` and compiled to `packages/db/dist`. Git ignores both. `build:api`, `dev:api`, `check` and all test commands create them, so nothing extra is needed after `npm ci`. Generation needs no database.

`DatabaseService` creates one client per process. Services inject it and use `database.client`. The connections are opened on demand, limited by the pool and closed on shutdown, after active requests have finished. The API never runs migrations. Run `npm run db:deploy` as a separate step.

The API also starts when PostgreSQL is unavailable. It then reports that it is not ready, and recovers without a restart.

## Requests

- **Versions.** The version is part of the path: `/api/v1`. Controllers declare it with `@Controller({ path: 'example', version: '1' })`. Add a new version only for incompatible changes.
- **Bodies.** Only JSON up to 100 KB is accepted.
- **Validation.** Describe input with DTO classes and `class-validator`. Undeclared properties are rejected.
- **Conversion.** Values keep the type they were sent with. Query and path values are therefore strings. Use a DTO with `@Type(() => Number)` and a validator to convert them. Declaring a parameter as `number` does not convert it.

## Errors

Every error has the same structure:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Invalid request data",
  "path": "/api/v1/example",
  "timestamp": "2026-01-01T12:00:00.000Z",
  "requestId": "3f0c8a52-6d0e-4a57-9d3e-0b6f6f1c2a11",
  "errors": [{ "field": "name", "messages": ["name must be a string"] }]
}
```

`errors` is present only for validation errors. Clients should use `code`, because messages can change.

| Status | Code                    | Cause                                                         |
| ------ | ----------------------- | ------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`      | The request data does not match the DTO                       |
| 400    | `BAD_REQUEST`           | Another invalid request, such as malformed JSON               |
| 401    | `UNAUTHORIZED`          | Authentication is required                                    |
| 403    | `FORBIDDEN`             | Access is denied                                              |
| 404    | `NOT_FOUND`             | Unknown route or resource                                     |
| 409    | `CONFLICT`              | Conflict with existing data, including unique constraints     |
| 413    | `PAYLOAD_TOO_LARGE`     | The body is too large                                         |
| 429    | `RATE_LIMITED`          | Too many attempts. `Retry-After` contains the seconds to wait |
| 500    | `INTERNAL_SERVER_ERROR` | Unexpected error                                              |
| 503    | `DATABASE_UNAVAILABLE`  | PostgreSQL cannot be reached                                  |

To send a specific code and message, throw `ApiException`. The text of all other exceptions is replaced with a general message, because it can contain request data or internal details. Stack traces are only logged.

## Logging

Development logs are readable text. All other environments write one JSON object per line:

```json
{
  "requestId": "6b4ef5ca-8ef1-49cb-8df5-55758b67cfe4",
  "level": "info",
  "timestamp": "2026-01-01T12:00:00.000Z",
  "message": "Request completed",
  "context": "HTTP",
  "method": "GET",
  "path": "/api/v1/health/ready",
  "statusCode": 200,
  "durationMs": 3
}
```

- Use the Nest `Logger` with a fixed message and an object: `logger.log('Check finished', { durationMs })`.
- The API creates an ID for every request and returns it in the `X-Request-Id` header. JSON records written while a request is handled contain it automatically.
- Request records never contain headers, bodies or query strings. Do not log passwords, tokens, cookies, connection strings or request bodies elsewhere.

## Health endpoints

| Endpoint                   | Meaning                                                           | Response                                |
| -------------------------- | ----------------------------------------------------------------- | --------------------------------------- |
| `GET /api/v1/health`       | The process is running. Does not use the database                 | 200                                     |
| `GET /api/v1/health/ready` | The API can reach PostgreSQL. The check takes at most two seconds | 200, or 503 with `DATABASE_UNAVAILABLE` |

Use the first to decide whether to restart a process and the second to decide whether to send it traffic.

## Security

Helmet sets the security headers, and CORS allows only the configured origins. All endpoints require an access token, except those marked with `@Public()`. API responses are sent with `Cache-Control: no-store`. The [authentication guide](authentication.md) describes sessions, CSRF protection and rate limits. The other endpoints have no rate limit yet.

## API documentation

Swagger UI is at `/docs` and the OpenAPI document at `/docs-json`. Both are outside the API prefix. They are disabled in production unless `SWAGGER_ENABLED=true`. Document the response type and every error of a new endpoint with the `@nestjs/swagger` decorators and `ErrorResponseDto`.

## Production build

```sh
npm ci
npm run build:api
export NODE_ENV=production
export CORS_ORIGIN=https://app.example.com APP_URL=https://app.example.com
export MAIL_HOST=smtp.example.com MAIL_FROM='Nodewatch <noreply@example.com>'
export AUTH_JWT_SECRET=<secret> MAIL_USER=<user> MAIL_PASSWORD=<password>
npm run start:api
```

In PowerShell, set the variables with `$env:NODE_ENV = "production"` first. Provide the database through `NODEWATCH_DATABASE_URL`. A process manager should run `node dist/main.js` in `apps/api` directly, so that it receives the termination signal and shuts down cleanly.

## Tests

`test/unit` covers configuration and HTTP behavior with an unreachable database. `test/e2e` uses the same kind of disposable server as the database integration tests, and simulates outages with a proxy. A small SMTP server in the test process receives the messages. No test uses the development database or Mailpit.

## Troubleshooting

| Symptom                                                                | Solution                                                                             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `Invalid configuration`                                                | Correct the listed variables in the shell or in `apps/api/.env`                      |
| `No database is configured`                                            | Run `npm run db:setup`, or set `NODEWATCH_DATABASE_URL`                              |
| `AUTH_JWT_SECRET must be set`                                          | Run `npm run api:setup`, or set the variable                                         |
| Every request answers 401                                              | Send an access token, or mark the endpoint with `@Public()`                          |
| `The API port is already in use`                                       | Set `API_PORT` to a free port                                                        |
| Readiness answers 503                                                  | Run `npm run db:status` and compare the port with the `target` in the startup log    |
| `Cannot find module '@nodewatch/db'` in the editor, lint or type check | Run `npm run build:db`                                                               |
| The browser reports a CORS error                                       | Add the exact origin, including the port, to `CORS_ORIGIN`                           |
| No email arrives                                                       | Run `npm run mail:status` and look for `Email could not be delivered` in the API log |
| A table does not exist                                                 | Run `npm run db:deploy`                                                              |

See [database operations](database-operations.md#troubleshooting) for problems with PostgreSQL itself.
