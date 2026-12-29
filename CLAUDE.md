# Nodewatch

Unified IT infrastructure monitoring, incident, asset and task management. Development is incremental. Check `docs/roadmap.md` for what is implemented before assuming a feature exists.

## Architecture

A modular monolith in an npm workspaces monorepo. The API and worker are two entry points that share domain rules and one PostgreSQL database. A workspace is the tenant boundary.

| Workspace         | Responsibility                                                                                                                                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | React UI. Landing page, status page, registration, email verification, sign-in, password recovery, and the application with workspaces, members, invitations, settings and account. Reaches data only through the API |
| `apps/api`        | NestJS REST API. Foundation, authentication, account email, workspaces with access control, members, invitations, ownership transfer, deletion and recovery, and assets                                               |
| `apps/worker`     | Scheduled checks and stale-result detection                                                                                                                                                                           |
| `packages/domain` | Business rules, independent of frameworks and persistence. Contains the permissions of roles, and the rules for members and assets                                                                                    |
| `packages/shared` | Contracts used by web, API and worker. Depends on no other workspace                                                                                                                                                  |
| `packages/db`     | Prisma schema, SQL migrations, database client, integrity checks and tests                                                                                                                                            |
| `packages/config` | TypeScript presets, ESLint rules and import boundaries                                                                                                                                                                |
| `tests/browser`   | End-to-end tests in real browsers with their own database, mail server and API                                                                                                                                        |
| `agents/python`   | Future host agents. Not an npm workspace                                                                                                                                                                              |
| `infra/docker`    | Future supporting files. PostgreSQL and Mailpit are in `compose.yaml`                                                                                                                                                 |

Details: `docs/architecture.md`, `docs/workspaces.md` (roles and tenancy), `docs/workspace-architecture.md` (approved design and phases), `docs/assets-architecture.md` (assets: database, rules and API implemented; pages, locations, tags and relationships planned), `docs/database.md`, `docs/database-operations.md`, `docs/backend.md`, `docs/frontend.md`, `docs/frontend-authentication.md`, `docs/application.md` (frame, workspaces, isolation of data), `docs/members-and-invitations.md`, `docs/settings.md` (settings, ownership, recovery, account), `docs/design-system.md`, `docs/branding.md`, `docs/design-references.md`, `docs/landing-page.md`, `docs/authentication.md`, `docs/email.md`, `docs/browser-tests.md`, `docs/development.md` (setup and conventions), `docs/technical-debt.md` (known debt with its deadline).

## Commands

Run from the repository root.

- `npm run check` runs formatting, lint, types and tests. Run it before reporting work as complete.
- `npm run format` and `npm run lint:fix` fix most style problems.
- `npm run dev:api` starts the API. `npm run test:api` needs no Docker, `npm run test:api:e2e` does.
- `npm run dev:web` starts the web app at `http://localhost:5173`. `build:web`, `preview:web`, `test:web` and `typecheck:web` also exist.
- `npm run test:web:e2e` tests the production build with the real API in Chromium. It needs Docker and `npm run test:web:e2e:setup` once. Run it after changes to authentication, routes or emails.
- `npm run api:setup` generates the signing secret in `apps/api/.env`. `dev:api` runs it.
- `NODE_ENV` has no default, and only `dev:api` chooses `development`. `start:api` needs it explicitly. Never add a fallback.
- `npm run build:packages` compiles the shared contracts, the domain rules and the database client. Lint and type checks need them after a clean install.
- `npm run db:up` starts the local PostgreSQL container and `npm run db:deploy` applies migrations. See `docs/database-operations.md`.
- `npm run mail:up` starts Mailpit, which receives all development email at `http://localhost:8025`. Tests use their own SMTP server.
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
- In the API, throw `ApiException` for errors with a specific code or message. Other exception texts never reach clients.
- Validate all input with DTOs. Conversion is explicit, so query and path values are strings unless a DTO uses `@Type`.
- Log a fixed message with an object of fields. Never log credentials, headers, bodies or query strings.
- Endpoints require an access token by default. Use `@Public()` only for a stated reason, and `@CurrentUser()` for the account. Tokens carry no roles.
- Endpoints that rely on the refresh cookie need `CsrfGuard`. Never return refresh tokens, digests or password hashes. Take the current session only from the access token, never from a parameter.
- Public endpoints must not reveal whether an account exists, neither by response nor by timing. Send email with `BackgroundTasksService`, after the database change.
- Run everything that depends on the password or on email tokens inside `UsersService.withLock`. A password change must end all sessions in the same transaction.
- Build email links from `AppConfig.appUrl` only, and markup with the `html` tag, which escapes values. Emails contain no images except the attached logo. Never log addresses or tokens.
- Use `@RequireVerifiedEmail()` for workspace creation and invitation acceptance.
- Put endpoints of a workspace below `workspaces/:workspaceId` with `@RequirePermission()`, or the API does not start. Take the ID and role from `@CurrentWorkspace()` only. Other entry points call `WorkspaceAccessService.require`.
- Run changes of members, roles, ownership, invitations and the workspace inside `WorkspaceAccessService.withLock`, which checks the role again. Record them with `WorkspaceEventsService` in the same transaction, without secrets or personal data.
- Define what a role may do only in `packages/domain/src/workspace-permissions.ts`. Check the current and the new role of a member with `canManageRole`, after locking the member.
- Run serious changes inside `ReauthenticationService.withPassword` with `@RateLimit(['reauthenticationPerUser'])`, and lock the workspace with `WorkspaceAccessService.lock` in the same transaction.
- Run transactions with `DatabaseService.transaction`, which repeats them after a deadlock. They must have no effects outside of the database.
- An invitation gives access only to the account with its verified address, never through the token alone. Answer it with the lock of `WorkspaceAccessService.lockForInvited`. Never return tokens or digests, and never claim that an email was delivered.
- Call `InvitationsService.revokeUnauthorized` wherever a member loses a role, and `revokeAll` where a workspace ends.
- Only `InvitationDeliveryService` changes the delivery of an invitation. `PENDING` means certainly not sent. Never repeat an email automatically that may have been sent.
- Answer with `RateLimitedException` when a limit depends on other workspaces, so that nobody learns about them.
- Convert IDs from clients with `parseUuid` before comparing them, because upper case is the same ID.
- Only `WorkspaceRecoveryService` may find deleted workspaces. Never add an exception to the workspace guard.
- Select email addresses of members only for roles with `members:view-emails`, and also limit searches by them.
- Return lists that can grow as `{ items, nextCursor }`.
- Document endpoints, responses and errors with the Swagger decorators.
- Add tests for important business logic. Follow `docs/browser-tests.md` for browser tests: no fixed waiting times, no retries, no traces, and secrets only from `inventPassword` or `keepSecret`.
- Scripts must work on both Windows and Linux.
- Do not hardcode credentials or secrets.

## Web application

- Follow the structure in `docs/frontend.md`. Features do not import each other. ESLint enforces the layers.
- Send requests only through `api` in `@/lib/api/api` or, for endpoints that need a user, `protectedApi` in `@/lib/auth/auth`, with a Zod schema that `satisfies` the contract in `@nodewatch/shared`.
- Keep API data in TanStack Query. Never retry mutations. Never store tokens or personal data in browser storage.
- The time in `lib/auth/running-refresh.ts` is the only thing about a session in browser storage. `last-workspace.ts` keeps two IDs, and nothing else about a workspace may be stored.
- The address alone decides which workspace is open. Build query keys of a workspace only with `workspaceKeys.one`, and pages of a workspace below `WorkspaceLayout` with `useCurrentWorkspace`.
- Show actions by `may(permission)` and `mayManage(role)`, which use the permissions from the API. Never write a table of roles in the web application. Use `@nodewatch/domain` there only to explain rules and to describe and check fields of assets, never to decide what a user may do.
- Send changes in a workspace with `useSingleMutation`, and with `withKnownOutcome` where a lost answer can be checked. Never show them before the API has confirmed them. Call `checkAccess` after failures.
- Send changes that need the password with `useSeriousAction`, `SeriousDialog` and `SeriousForm`. After an unknown outcome, only checking may be offered, never another attempt.
- Put pages about the person below `AccountLayout`, and pages of the settings of a workspace below `WorkspaceSettingsLayout`. The former must work without a workspace.
- Never say that an invitation email was delivered or received. `SENT` means that the mail server took it. Keep the status of an invitation apart from its delivery.
- Remove the cached data of a workspace only together with its page. Use `toast` only below `AppLayout`, for results and never for problems.
- Give an entry in `layouts/app/destinations.ts` a path only together with its page. Planned entries are neither links nor buttons.
- Put `Hint` directly around a `<button>` or `<a>`. Menus and hints close without an animation. Test the sidebar in both widths with a real pointer.
- Only `AuthSession` may call endpoints that change the refresh cookie. It holds the lock that all tabs share. Never refresh again automatically after an unknown outcome.
- After a change of the own name or sessions, call `refreshAccount` and `announceAccountChange`. Messages between tabs contain no names. Put `UnsavedChanges` into forms that keep what somebody typed.
- Use `useAction` from `lib/use-action.ts`, not `useMutation`, for passwords and email tokens. Mark public queries with `meta: { isPublic: true }`, because all others are removed when the user changes.
- Add a route guard only together with the pages it leads to.
- Follow `docs/design-system.md`. Use the design tokens, such as `bg-card`, the `type-` classes and existing components, and no color values or `dark:` classes. Check both themes.
- Before building a page, read `docs/design-references.md` for its approved direction and `docs/branding.md` for the logo.
- Show the logo only with `NodewatchLogo`. Never change its shapes, and never use its dot as a status.
- Adapt new shadcn/ui components as described there, and never overwrite existing ones. Add them to the showcase at `/dev/ui`.
- Follow `docs/landing-page.md` for the start page. Its demos use `scenario.ts` only, keep their state to themselves, send no requests, never call `useAuth`, and work with reduced motion.
- Build pages around an account in `AuthLayout`, inside `GuestOnly` if they are for guests, and pages for signed-in users in `AppLayout` inside `RequireSession`. Never call `useAuth` outside them on public pages, because it sends a request. Use `useIsKnownUser` there.
- Never say that an account was created or an email was sent after registration. The result must be the same for known addresses.
- Keep `features/auth/account-rules.ts` identical to the DTOs of the API. Never trim passwords or limit fields with `maxLength`, which cuts pasted text.
- Take tokens of email links with `lib/link-token.ts` only. Never put them into component state, caches, storage, addresses or logs, and never use one without a click.
- Leave out links to pages that do not exist.
- Use `useNewPasswordForm` with `NewPasswordFields` for new passwords, `EmailRequestForm` for requested emails, and `useEmailLink` for pages behind their links.
- Take the texts of failed attempts from `useFailure` and check addresses with `checkEmail` from `lib/check-email.ts`.
- Keep `lib/zod-without-eval.ts` the first import of `main.tsx`.
- Build forms like `SignInForm`: passwords stay out of React state, and messages appear in a reserved place, so that nothing moves. See `docs/frontend-authentication.md`.
- Import nothing from `src/dev`. It is for development only.
- Never show invented data or a status that was not measured. Do not rely on color alone.
- `VITE_` variables are public. Never put secrets in them.

## Tenancy and database

- Preserve workspace-level tenant isolation. Scope every operational query by `workspaceId` and verify membership and role on the server. Never trust a role or workspace sent by a client without checking it.
- New operational tables include `workspaceId` and use composite foreign keys. Accounts and sessions are global.
- `Membership.role = 'OWNER'` is the only record of ownership. The database requires exactly one owner for each workspace at the end of a transaction. Create both together, and demote the old owner before promoting the new one. Never choose an owner automatically.
- Viewers cannot receive work, which triggers enforce. Set `Task.completedById` when a task is finished, and never guess it, because empty means unknown. A reopened task of a viewer must lose its assignee.
- `deletedAt` hides a workspace. Filter it in queries that start from a user. Never delete workspaces or `WorkspaceEvent` rows. How long data is kept is an open decision, see `docs/database.md`.
- Take inventory numbers only from `reserveInventoryNumbers`, and count assets for the limit after it. Add 1 to `Asset.version` in every update.
- Write `externalInventoryNumber` and `externalInventoryKey` together, from `checkExternalInventoryNumber`. Never use the external number as a reference to an asset.
- Apply requests to assets only with `applyInput`, and read and answer them only through `asset-rows.ts`, which selects restricted columns by permission and names every field. Lock the membership of a new responsible person before the asset.
- Assets need the `version` that the person has seen for every change. Saving one never connects to its addresses.
- Call `lockWorkspaceStructure` before counting locations or tags, and before locking assets if the transaction also changes the structure.
- Store addresses, texts, `nameKey` and `specs` only as the functions in `packages/domain/src/assets` return them. When a field of `specs` gets another name or unit, increase `SPECS_VERSION` and add a step to `SPEC_UPGRADES`.
- Send technical details of assets only with `assets:view-details`. Build answers field by field, use `AssetReference` in other features, and limit fields, filters, sorting, search and activity with `asset-access.ts` and `asset-history.ts`. Events contain names of fields, never entered texts.
- Do not assume that an asset has only one monitor (TD-25).
- Preserve existing database migrations. Never modify applied migrations without explicit approval; add a new one.
- Preserve the custom SQL checks, which are not visible in the Prisma schema. Keep the partial index declarations in `schema.prisma` identical to the migration, or Prisma will generate `DROP INDEX`.
- Stay on Prisma 7 unless an upgrade is requested. The dependency overrides in `package.json` are explained in `docs/development.md`.
- Keep Prisma inside `packages/db`. Applications inject `DatabaseService` and never create clients or run migrations.
- Use `NODEWATCH_DATABASE_URL` to select another server. `DATABASE_URL` in the shell is ignored on purpose.
- Register new CHECK constraints, partial indexes and triggers in `packages/db/scripts/constraints.mjs`.
- Create migrations with `npm run db:migrate`, review the SQL, then run `npm run db:deploy`. Never use `prisma db push`.
- Avoid destructive database operations. Never remove the `nodewatch-postgres-data` volume or reset the development database. Tests must use their own databases.
- Other projects run in Docker on developer machines. Touch only `nodewatch` resources.
- Never print `packages/db/.env`, `apps/api/.env`, connection strings or the output of `docker compose config`.
