# Backend

The API is a NestJS 12 application in `apps/api`. It provides the technical foundation: configuration, database access, error handling, logging, health checks and documentation, as well as [authentication](authentication.md) and the management of [workspaces](#workspaces), their members and invitations. It has no monitoring endpoints and no WebSocket support yet.

## Quick start

```powershell
npm ci
npm run db:up
npm run db:deploy
npm run mail:up
npm run dev:api
```

The API then answers at `http://localhost:3000/api/v1/health`, and its documentation is at `http://localhost:3000/docs`. `dev:api` runs the API as `development` and generates the only other required setting, a signing secret, in `apps/api/.env`. [Mailpit](email.md) shows the messages that the API sends at `http://localhost:8025`. The API also works without it.

## Commands

| Command                | Purpose                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| `npm run dev:api`      | Start the API and restart it when a file in `apps/api/src` changes               |
| `npm run api:setup`    | Generate the signing secret, unless there is one. `dev:api` runs it              |
| `npm run build:api`    | Generate the database client and compile the shared packages and the API         |
| `npm run start:api`    | Start the compiled API. Run `build:api` first and set [`NODE_ENV`](#environment) |
| `npm run test:api`     | Run the tests that need no database or Docker                                    |
| `npm run test:api:e2e` | Run the tests on a disposable PostgreSQL container                               |
| `npm run db:generate`  | Generate the Prisma Client source only                                           |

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
    security/      Random tokens and their digests
    pagination.ts  Cursors of lists
    errors/        ApiException, the exception filter and the error response
    logging/       Request IDs, request records and the log format
    validation/    Global validation of request data
    openapi/       Swagger setup
  modules/
    auth/          Accounts, sessions and the guard that protects all endpoints
    mail/          SMTP transport and message templates
    users/         Account storage
    workspaces/    Workspaces and their history. access/ checks members and roles, invitations/ lets people join
    health/        Liveness and readiness endpoints
```

Each feature gets a directory in `modules/` with its module, controller, DTOs and services. Controllers translate between HTTP and services. Business rules belong in `packages/domain`. `ConfigModule` and `DatabaseModule` are global, so features can inject `AppConfig` and `DatabaseService` without importing a module.

## Configuration

Defaults suit local development. Two settings have none: `NODE_ENV`, which `npm run dev:api` sets, and `AUTH_JWT_SECRET`, which `npm run api:setup` generates. Change settings in `apps/api/.env` or in the shell, which takes precedence. `apps/api/.env.example` lists them all, and the [authentication guide](authentication.md#configuration) describes those that start with `AUTH_`. The [email guide](email.md#configuration) describes `APP_URL`, `MAIL_*` and the lifetimes of links. The API validates everything at startup. It lists all invalid settings by name, without their values, and stops. An invalid `NODE_ENV` is reported alone, because the rules for the others depend on it.

| Variable                                   | Default                                  | Purpose                                                                                                                                  |
| ------------------------------------------ | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                 | None, [required](#environment)           | `development`, `test` or `production`                                                                                                    |
| `API_HOST`                                 | `127.0.0.1`                              | Address to listen on. Use `0.0.0.0` inside a container                                                                                   |
| `API_PORT`                                 | `3000`                                   | Port to listen on                                                                                                                        |
| `API_TRUSTED_PROXY_HOPS`                   | `0`                                      | Number of reverse proxies in front of the API. [Rate limits](authentication.md#rate-limits) depend on it                                 |
| `API_PREFIX`                               | `api`                                    | First part of every API path                                                                                                             |
| `CORS_ORIGIN`                              | `http://localhost:5173`                  | Trusted browser origins, separated by commas. Required in production. A wildcard is rejected                                             |
| `LOG_LEVEL`                                | `debug` in development, otherwise `info` | `fatal`, `error`, `warn`, `info`, `debug` or `verbose`                                                                                   |
| `SWAGGER_ENABLED`                          | `true` in development, otherwise `false` | Serve the documentation                                                                                                                  |
| `DATABASE_POOL_MAX`                        | `10`                                     | Largest number of connections per process                                                                                                |
| `DATABASE_CONNECTION_TIMEOUT_MS`           | `5000`                                   | Time to wait for a connection                                                                                                            |
| `DATABASE_IDLE_TIMEOUT_MS`                 | `30000`                                  | Time after which an unused connection is closed                                                                                          |
| `DATABASE_STATEMENT_TIMEOUT_MS`            | `15000`                                  | Time after which PostgreSQL cancels a statement                                                                                          |
| `WORKSPACE_LIMIT_PER_USER`                 | `20`                                     | New workspaces of one account within `AUTH_RATE_LIMIT_WINDOW_SECONDS`                                                                    |
| `WORKSPACE_CHANGE_LIMIT_PER_USER`          | `200`                                    | Changes of members and settings by one account, for each endpoint and window                                                             |
| `WORKSPACE_MAX_PEOPLE`                     | `200`                                    | Members and pending invitations of one workspace, 1 to 10000                                                                             |
| `ASSET_CHANGE_LIMIT_PER_USER`              | `2000`                                   | Changes of assets by one account, for all endpoints together, within the same window. See [how it counts](authentication.md#rate-limits) |
| `WORKSPACE_MAX_ASSETS`                     | `10000`                                  | Assets of one workspace, also archived ones. A lower value keeps what exists                                                             |
| `WORKSPACE_MAX_LOCATIONS`                  | `1000`                                   | Locations of one workspace. Nothing creates them yet                                                                                     |
| `WORKSPACE_MAX_TAGS`                       | `200`                                    | Tags of one workspace. As above                                                                                                          |
| `INVITATION_TTL_DAYS`                      | `7`                                      | Days until an invitation expires, 1 to 30                                                                                                |
| `INVITATION_RESEND_COOLDOWN`               | `60`                                     | Seconds between two invitations of one workspace to one address, 60 to 3600                                                              |
| `INVITATION_LIMIT_PER_USER`                | `20`                                     | Invitations sent by one account within `AUTH_RATE_LIMIT_WINDOW_SECONDS`                                                                  |
| `INVITATION_LIMIT_PER_WORKSPACE`           | `50`                                     | Invitations sent by one workspace within the same window                                                                                 |
| `INVITATION_RECIPIENT_LIMIT_PER_WORKSPACE` | `5`                                      | Invitations of one workspace to one address within 24 hours                                                                              |
| `INVITATION_RECIPIENT_LIMIT`               | `20`                                     | Invitations of all workspaces to one address within 24 hours                                                                             |
| `INVITATION_CONFIRMATION_MAX_AGE_DAYS`     | `90`                                     | Oldest confirmation of an address that is enough to answer invitations without the link                                                  |

### Environment

`NODE_ENV` has no default. Without one of the three values, the API does not start, so a deployment that forgets it cannot run with weaker settings.

| Value         | Used by                            | Differences                                                                                                                           |
| ------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `development` | `npm run dev:api`                  | Public documentation, detailed log, cookies without `Secure`, `http` addresses                                                        |
| `test`        | The tests, which set it themselves | Like development, but without the documentation and the detailed log                                                                  |
| `production`  | Every deployment                   | `https` addresses, `Secure` cookies and encrypted email. The origins, the address of the application and the mail server are required |

Only `dev:api` chooses `development` by itself. A value in the shell or in `apps/api/.env` has priority. Nothing has to be changed in an existing `.env` file. `npm run start:api` needs the value explicitly, also on a developer machine:

```sh
NODE_ENV=development npm run start:api
```

In PowerShell, run `$env:NODE_ENV = "development"` first. The variable then stays set in this window.

### Database connection

The API has no database credentials of its own. `@nodewatch/db/env` reads them from `packages/db/.env`, as the Prisma commands do. To use another server, set `NODEWATCH_DATABASE_URL`.

A `DATABASE_URL` in the shell is ignored, because it may belong to another project. The API logs the host, port and database name at startup, so the target is always visible.

## Database client

`packages/db` contains everything specific to Prisma. Applications import only its public interface:

| Export                  | Content                                                                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@nodewatch/db`         | `createDatabaseClient`, its types, functions that classify database errors, and `reserveInventoryNumbers` and `lockWorkspaceStructure` for [assets](assets-architecture.md#limits) |
| `@nodewatch/db/env`     | The connection string for the current environment                                                                                                                                  |
| `@nodewatch/db/testing` | `TestServer`, which provides disposable databases for tests                                                                                                                        |

ESLint rejects imports of `@prisma/*` and `pg` in the applications.

The generated client is written to `packages/db/src/generated/prisma` and compiled to `packages/db/dist`. Git ignores both. `build:api`, `dev:api`, `check` and all test commands create them, so nothing extra is needed after `npm ci`. Generation needs no database.

`DatabaseService` creates one client per process. Services inject it and use `database.client`. The connections are opened on demand, limited by the pool and closed on shutdown, after active requests have finished. Run every transaction with `database.transaction`. It repeats one that PostgreSQL ended because of a deadlock or a serialization failure, at most three times. The function must therefore have no effects outside of the database, such as emails. The API never runs migrations. Run `npm run db:deploy` as a separate step.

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

| Status | Code                                                                                     | Cause                                                                                                        |
| ------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR`                                                                       | The request data does not match the DTO                                                                      |
| 400    | `INVALID_CURRENT_PASSWORD`                                                               | The password entered again is wrong                                                                          |
| 400    | `CONFIRMATION_MISMATCH`                                                                  | The entered name is not that of the workspace                                                                |
| 400    | `BAD_REQUEST`                                                                            | Another invalid request, such as malformed JSON                                                              |
| 401    | `UNAUTHORIZED`                                                                           | Authentication is required                                                                                   |
| 403    | `FORBIDDEN`                                                                              | Access is denied                                                                                             |
| 403    | `EMAIL_NOT_VERIFIED`                                                                     | The endpoint needs a verified address                                                                        |
| 403    | `PERMISSION_DENIED`                                                                      | The role in this workspace does not allow it                                                                 |
| 403    | `EMAIL_CONFIRMATION_REQUIRED`                                                            | The address was confirmed too long ago, or before the invitation of an admin. Use `POST /auth/confirm-email` |
| 403    | `WRONG_ACCOUNT`                                                                          | The invitation is for another address                                                                        |
| 404    | `NOT_FOUND`                                                                              | Unknown route or resource                                                                                    |
| 404    | `WORKSPACE_NOT_FOUND`                                                                    | The workspace is unknown, deleted, or the user is not a member                                               |
| 404    | `MEMBER_NOT_FOUND`                                                                       | The person is not a member of this workspace                                                                 |
| 404    | `INVITATION_NOT_FOUND`                                                                   | The workspace has no such invitation, or it is not for this account                                          |
| 409    | `CONFLICT`                                                                               | Conflict with existing data, including unique constraints                                                    |
| 409    | `OWN_MEMBERSHIP`                                                                         | Users cannot change, remove or appoint themselves                                                            |
| 409    | `OWNER_CANNOT_LEAVE`                                                                     | The owner has to transfer the workspace first                                                                |
| 409    | `OWNER_IS_ONLY_MEMBER`                                                                   | There is nobody to transfer to. The workspace can be deleted                                                 |
| 409    | `MEMBER_NOT_VERIFIED`                                                                    | The new owner needs a verified address                                                                       |
| 409    | `RECOVERY_PERIOD_OVER`                                                                   | The workspace was deleted more than 30 days ago                                                              |
| 409    | `ALREADY_MEMBER`                                                                         | The person is a member already                                                                               |
| 409    | `INVITATION_PENDING`                                                                     | The address has a pending invitation. Send it again instead                                                  |
| 409    | `MEMBER_LIMIT_REACHED`                                                                   | The workspace has as many people as allowed, including pending invitations                                   |
| 409    | `INVITATION_ACCEPTED`, `INVITATION_DECLINED`, `INVITATION_REVOKED`, `INVITATION_EXPIRED` | The invitation is no longer pending                                                                          |
| 413    | `PAYLOAD_TOO_LARGE`                                                                      | The body is too large                                                                                        |
| 429    | `RATE_LIMITED`                                                                           | Too many attempts. `Retry-After` contains the seconds to wait                                                |
| 429    | `INVITATION_RECENTLY_SENT`                                                               | The address got an email a moment ago. `Retry-After` contains the seconds to wait                            |
| 429    | `INVITATION_RECIPIENT_LIMIT`                                                             | This workspace sent the address too many invitations today                                                   |
| 500    | `INTERNAL_SERVER_ERROR`                                                                  | Unexpected error                                                                                             |
| 503    | `DATABASE_UNAVAILABLE`                                                                   | PostgreSQL cannot be reached                                                                                 |
| 503    | `DATABASE_CONFLICT`                                                                      | Simultaneous changes blocked each other. Try again                                                           |

A unique constraint becomes `CONFLICT` without details. To explain one to the user, catch it with `isUniqueViolation(error, index)` from `@nodewatch/db`, which compares the name of the index, and throw an `ApiException`. Pass every other error on. Checking for the value before writing is not enough, because another request can be faster.

To send a specific code and message, throw `ApiException`. The text of all other exceptions is replaced with a general message, because it can contain request data or internal details. Stack traces are only logged.

`DATABASE_CONFLICT` means that simultaneous changes blocked each other several times. Nothing was saved, and `Retry-After` says when to try again.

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

## Workspaces

All paths start with `/api/v1`.

| Endpoint                                                         | Needs                    | Result                                                   |
| ---------------------------------------------------------------- | ------------------------ | -------------------------------------------------------- |
| `POST /workspaces`                                               | A verified email address | 201 with the workspace. The user becomes its owner       |
| `GET /workspaces`                                                | An access token          | The active workspaces of the user, by name and ID        |
| `GET /workspaces/:workspaceId`                                   | `workspace:view`         | The workspace. These are also its settings               |
| `PATCH /workspaces/:workspaceId`                                 | `workspace:manage`       | The renamed workspace                                    |
| `POST /workspaces/:workspaceId/delete`                           | `workspace:delete`       | The time of the deletion and the end of the recovery     |
| `GET /workspaces/:workspaceId/members`                           | `workspace:view`         | `{ items, nextCursor }`                                  |
| `GET /workspaces/:workspaceId/members/:userId`                   | `workspace:view`         | One member                                               |
| `PATCH /workspaces/:workspaceId/members/:userId`                 | `members:manage`         | The member and the number of unassigned tasks and assets |
| `DELETE /workspaces/:workspaceId/members/:userId`                | `members:manage`         | The number of unassigned tasks and assets                |
| `POST /workspaces/:workspaceId/leave`                            | `workspace:view`         | 204                                                      |
| `POST /workspaces/:workspaceId/transfer`                         | `ownership:transfer`     | The workspace with the new role of the user              |
| `GET /deleted-workspaces`                                        | An access token          | The deleted workspaces that the user can restore         |
| `POST /deleted-workspaces/:deletedWorkspaceId/restore`           | To be its owner          | The restored workspace                                   |
| `GET /workspaces/:workspaceId/invitations`                       | `members:manage`         | `{ items, nextCursor }`                                  |
| `POST /workspaces/:workspaceId/invitations`                      | `members:manage`         | 201 with the invitation                                  |
| `POST /workspaces/:workspaceId/invitations/:invitationId/resend` | `members:manage`         | The invitation with its new period                       |
| `DELETE /workspaces/:workspaceId/invitations/:invitationId`      | `members:manage`         | 204. The invitation is revoked                           |
| `POST /invitations/preview`                                      | The token of a link      | What the link offers, without signing in                 |
| `GET /invitations`                                               | A verified email address | The pending invitations for the address of the user      |
| `POST /invitations/:invitationId/accept`                         | A verified email address | The workspace, with the user as a member                 |
| `POST /invitations/:invitationId/decline`                        | A verified email address | 204                                                      |

A workspace always has these fields:

```json
{
  "id": "0b9f1c52-5a0e-4c0c-8a53-2f3f2f1f7a10",
  "name": "Support",
  "role": "VIEWER",
  "permissions": ["workspace:view"],
  "createdAt": "2026-01-01T12:00:00.000Z",
  "updatedAt": "2026-01-01T12:00:00.000Z"
}
```

`permissions` is for showing and hiding controls. The API checks every request itself.

### Members

- The body of `PATCH` is `{ "role": "VIEWER" }`. `OWNER` is not accepted. The permission of the endpoint only opens the door: `MembersService` also compares the current and the new role of the member with that of the user, inside the transaction.
- `Task.completedById` is never guessed. It is empty when nobody recorded who finished a task.
- The list accepts `search`, `role`, `limit` (50, at most 100) and `cursor`. It is sorted by name.
- `email` is `null` when the user may not see it. Such addresses never leave the database, and a search does not find people by them.

### Deleting and transferring

Both need the name of the workspace and the password of the user, and a transfer also the new owner. A recovery needs `currentPassword` only.

```json
{
  "userId": "7c0d6a0e-3a55-4b83-9c5b-0d8f7f0c2b11",
  "workspaceName": "Engineering",
  "currentPassword": "A sufficiently long example passphrase"
}
```

`AUTH_REAUTHENTICATION_LIMIT` limits the attempts of an account over all such endpoints together. For another serious change, run it inside `ReauthenticationService.withPassword`, lock the workspace with `WorkspaceAccessService.lock` in the same transaction, and add `@RateLimit(['reauthenticationPerUser'])`.

Only `WorkspaceRecoveryService` finds deleted workspaces. It has endpoints of its own, so the guard for active workspaces has no exceptions.

### Invitations

To invite somebody, send `{ "email": "sam@example.com", "role": "MEMBER" }`. The answer is the same whether or not the address has an account:

```json
{
  "id": "5d0b8f0e-6a39-4a8f-8f3c-0f6f7f1f2b10",
  "email": "sam@example.com",
  "role": "MEMBER",
  "status": "PENDING",
  "delivery": "PENDING",
  "invitedBy": {
    "userId": "7c0d6a0e-3a55-4b83-9c5b-0d8f7f0c2b11",
    "firstName": "Alex",
    "lastName": "Morgan"
  },
  "createdAt": "2026-01-01T12:00:00.000Z",
  "lastSentAt": "2026-01-01T12:00:00.000Z",
  "resendAvailableAt": "2026-01-01T12:01:00.000Z",
  "expiresAt": "2026-01-08T12:00:00.000Z"
}
```

- **Status** is `PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED` or `EXPIRED`. It is derived from the stored times. The list accepts `status`, `limit` (50, at most 100) and `cursor`, and starts with the latest invitation.
- **Delivery** is about the latest email, and says nothing about the status. `PENDING` and `SENDING` mean that the API is still trying, `SENT` that the mail server has accepted the message, `FAILED` that it was not sent, and `UNKNOWN` that it may or may not have arrived. [Email](email.md#invitations) explains how the API recovers.
- **Capacity.** Members and pending invitations share the places of a workspace (`WORKSPACE_MAX_PEOPLE`). Expired, declined and revoked invitations take none. Accepting uses the place that the invitation already had, so it works in a full workspace. If somebody lowers the setting below the number of members, nobody else can join, and nobody is removed.
- **Admins** see all invitations, but get `PERMISSION_DENIED` for those that offer the role Admin.
- **Resending** works for pending and expired invitations. It replaces the link and starts a new period.
- **Links** are never part of a response.

To accept or decline, send `{ "token": "…" }` if the person followed the link, and `{}` or no body if not. The account must have the invited address. Without the token, `INVITATION_CONFIRMATION_MAX_AGE_DAYS` applies. **For the role Admin**, accepting without the token also needs a confirmation of the address that happened after the latest email of the invitation was requested. A person who registers and verifies after being invited meets this. Accepting again returns the workspace while the user is a member, so a client can repeat the request after a lost answer.

Accepting happens in one transaction that locks the workspace. It checks the invitation and the permission of the inviter again, adds the membership, closes the invitation and writes the history. If one of these steps fails, nothing is saved.

#### Limits for invitations

| Limit                           | Default                           | Counted                    |
| ------------------------------- | --------------------------------- | -------------------------- |
| Per account and per workspace   | 20 and 50 in 15 minutes           | In the memory of a process |
| Pause for one address           | 60 seconds                        | In the database            |
| Per address in one workspace    | 5 in 24 hours                     | In the history             |
| Per address in all workspaces   | 20 in 24 hours                    | In the history             |
| Previews of links per IP        | `AUTH_TOKEN_LIMIT_PER_IP`         | In the memory of a process |
| Answers and lists of an account | `WORKSPACE_CHANGE_LIMIT_PER_USER` | In the memory of a process |

New and repeated invitations count together. Limits in memory restart with the process and apply to each process separately. Those in the database do not. Invitations for one address wait for each other in the database, so simultaneous requests cannot exceed a limit per address.

`INVITATION_RECIPIENT_LIMIT` is about the emails of the own workspace only. When the emails of other workspaces reach the common limit, the answer is the ordinary `RATE_LIMITED`. Its `Retry-After` is the length of the usual window, not the real end of the limit. A sender who counts their own requests exactly could still suspect that others have invited the address.

#### Requirements for the web application

The [page behind the link](members-and-invitations.md#with-the-link) follows these rules. The contracts are in `packages/shared/src/invitations.ts` and `workspaces.ts`.

**The token** is `?token=` in the address of the link:

1. Add `/invite` to `lib/link-token.ts`. It takes the token out of the address with `history.replaceState` before the application starts, so that neither the browser history, a `Referer` header nor an error report contains it. Until then, it stays in the address bar.
2. Keep the token in the memory of the page only. Never put it into component state, the query cache, browser storage, another address or a log.
3. Send it in the body of `POST /invitations/preview`, which needs no session and changes nothing. Send it again with `accept` or `decline`, and only after a click, because mail scanners open links.
4. The token is lost when the page is reloaded, or when somebody signs in or registers in another tab. That is intended. Do not work around it. After signing in, show `GET /invitations`, where the same invitation appears without the token.
5. Forget the token after an answer, after signing out and when the account changes. Sending the same request again after a lost answer is safe, so keep it until an answer arrives.
6. A link opened again shows what happened: 409 with the code of the closed invitation. An unknown or replaced link, and any link to a deleted workspace, gives 400 `INVALID_TOKEN`.

**Answers:**

| Situation                                                | Show                                                                                                                                          |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| No session                                               | The preview, with signing in and registering for the invited address                                                                          |
| `WRONG_ACCOUNT`                                          | The invited address from the preview, and a way to change the account                                                                         |
| `EMAIL_NOT_VERIFIED`                                     | The usual way to verify the address                                                                                                           |
| `EMAIL_CONFIRMATION_REQUIRED`, or `confirmationRequired` | A button for `POST /auth/confirm-email`. Its link leads to the existing page `/verify-email`. Then load `GET /invitations` again              |
| `MEMBER_LIMIT_REACHED` while accepting                   | That the workspace is full. The invitation stays valid                                                                                        |
| `delivery` for managers                                  | Never "delivered" for `SENT`. For `FAILED` and `UNKNOWN`, offer to send it again after `resendAvailableAt`. That makes the older link invalid |
| 429                                                      | When to try again, from `Retry-After`. Do not explain which limit it was unless the code says so                                              |

**Switching the workspace.** There is no active workspace on the server, and no request to change it. The ID in the path decides, so two tabs can show two workspaces.

- Load `GET /workspaces` after signing in and after joining, leaving, creating, deleting or restoring one. It has the role and the permissions in each.
- Include the workspace ID in every query key, and ignore late answers for another ID.
- On `WORKSPACE_NOT_FOUND`, remove the data of this workspace and load the list again. The user was removed, or it was deleted. On `PERMISSION_DENIED`, load the workspace again, because the role has changed.
- `permissions` decides which controls to show, never what is allowed.
- After a transfer, use the returned workspace: the user is an admin now. After a deletion, the workspace moves from `GET /workspaces` to `GET /deleted-workspaces` of its owner. Say before the deletion that it ends all invitations for good.

### Protecting endpoints of a workspace

Put them below `workspaces/:workspaceId` and state the permission:

```ts
@Controller({ path: 'workspaces/:workspaceId/assets', version: '1' })
export class AssetsController {
  @Get()
  @RequirePermission('workspace:view')
  list(@CurrentWorkspace() { workspaceId }: WorkspaceAccess) {
    return this.assets.list(workspaceId);
  }
}
```

- `WorkspaceAccessGuard` is global. It checks the membership, that the workspace is active, and the permission of the role, with one query. Unknown, deleted, foreign and malformed IDs all answer 404.
- The API does not start when such an endpoint has no permission, is public, or names the parameter differently.
- Take the ID from `@CurrentWorkspace()` only, and use it in every query, also for a single record: `{ workspaceId, id }`.
- Which role has which permission is decided in `packages/domain` only.
- Code without an HTTP request, such as a WebSocket subscription, calls `WorkspaceAccessService.require`. Import `WorkspacesModule` for it.

### Changing members, roles or the workspace

The role can change between the guard and the change. Run sensitive changes inside `WorkspaceAccessService.withLock`. It locks the workspace, checks the user again and passes the transaction on:

```ts
await this.access.withLock(workspace, 'members:manage', async (tx) => {
  // Change the rows with tx, and record the event in the same transaction.
});
```

Lock an account before a workspace, and a workspace before any other row. Do not send emails or requests inside.

### History

`WorkspaceEventsService.record` adds an entry to the history of a workspace and needs the transaction of the change. Add each new event with its exact metadata to the type `WorkspaceEvent`. It must not contain secrets, email addresses, names of people or request bodies. Only the [history of an asset](#assets) can be read.

## Assets

The [asset architecture](assets-architecture.md#api) explains the rules, errors and transactions. Below `/api/v1/workspaces/:workspaceId`:

| Endpoint                        | Permission       | Answer                                                             |
| ------------------------------- | ---------------- | ------------------------------------------------------------------ |
| `GET /assets`                   | `workspace:view` | One page, with search, filters and order                           |
| `POST /assets`                  | `assets:manage`  | 201 with the asset, or 200 when the same request created it before |
| `GET /assets/:assetId`          | `workspace:view` | The asset, also when it is archived                                |
| `PATCH /assets/:assetId`        | `assets:manage`  | The changed asset. Needs its `version`                             |
| `POST /assets/:assetId/archive` | `assets:manage`  | The archived asset. Needs its `version`                            |
| `POST /assets/:assetId/restore` | `assets:manage`  | The restored asset. Needs its `version`                            |
| `GET /assets/:assetId/activity` | `workspace:view` | One page of the history, the newest first                          |

Without `assets:view-details`, `details` is `null` everywhere, the search uses only the name and the inventory number, and filters by location and tag answer `403 PERMISSION_DENIED`.

- **New columns** reach an answer only through `asset-rows.ts`. Decide there whether they belong to the overview or to the details, and add them to `ASSET_FIELD_PERMISSIONS` and to the test of exact fields.
- **New filters** need an entry in `ASSET_FILTER_PERMISSIONS` and in `conditions` of `asset-query.ts`. Every condition names the `workspaceId`, also inside of a subquery.
- **Other changes of assets** go through the same steps as `AssetsService.update`: lock the membership and then the asset, compare states with `assetChangeEvents`, add 1 to `version`, and record the events in the same transaction.
- Saving an asset never connects to its addresses.

## Health endpoints

| Endpoint                   | Meaning                                                           | Response                                |
| -------------------------- | ----------------------------------------------------------------- | --------------------------------------- |
| `GET /api/v1/health`       | The process is running. Does not use the database                 | 200                                     |
| `GET /api/v1/health/ready` | The API can reach PostgreSQL. The check takes at most two seconds | 200, or 503 with `DATABASE_UNAVAILABLE` |

Use the first to decide whether to restart a process and the second to decide whether to send it traffic.

## Security

Helmet sets the security headers, and CORS allows only the configured origins. All endpoints require an access token, except those marked with `@Public()`. API responses are sent with `Cache-Control: no-store`. The [authentication guide](authentication.md) describes sessions, CSRF protection and rate limits. Creating and changing workspaces is limited for each account. Endpoints that only read have no rate limit yet.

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

| Symptom                                                                | Solution                                                                                  |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `Invalid configuration`                                                | Correct the listed variables in the shell or in `apps/api/.env`                           |
| `No database is configured`                                            | Run `npm run db:setup`, or set `NODEWATCH_DATABASE_URL`                                   |
| `NODE_ENV must be set to one of …`                                     | Use `npm run dev:api`, or set the [variable](#environment) for `start:api`                |
| `AUTH_JWT_SECRET must be set`                                          | Run `npm run api:setup`, or set the variable                                              |
| `Endpoints of a workspace need …` at the start                         | Add `@RequirePermission()` to the listed endpoints, and name the parameter `:workspaceId` |
| Every request answers 401                                              | Send an access token, or mark the endpoint with `@Public()`                               |
| `The API port is already in use`                                       | Set `API_PORT` to a free port                                                             |
| Readiness answers 503                                                  | Run `npm run db:status` and compare the port with the `target` in the startup log         |
| `Cannot find module '@nodewatch/db'` in the editor, lint or type check | Run `npm run build:packages`                                                              |
| The browser reports a CORS error                                       | Add the exact origin, including the port, to `CORS_ORIGIN`                                |
| No email arrives                                                       | Run `npm run mail:status` and look for `Email could not be delivered` in the API log      |
| A table does not exist                                                 | Run `npm run db:deploy`                                                                   |

See [database operations](database-operations.md#troubleshooting) for problems with PostgreSQL itself.
