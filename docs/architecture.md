# Architecture decision 001 — one codebase, two runtime processes

## Scope

The MVP checks HTTP services, tracks equipment and coordinates incident response. No host agent is required to demonstrate the first outage. Equipment without a monitor displays **Not monitored**. A configured service without fresh results displays **Unknown**.

## Components

| Location                   | Technology                 | Responsibility                                                                   | Status                                                                                                              |
| -------------------------- | -------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| apps/web                   | React, Vite and TypeScript | Workspace selector, overview, assets, incidents, board and notifications         | Start page, system status, account pages, sessions, workspaces, members and settings implemented                    |
| apps/api                   | NestJS and TypeScript      | Authentication, access control and REST endpoints. Later WebSocket subscriptions | Foundation, authentication, health endpoints, and the management of workspaces, members and invitations implemented |
| apps/worker                | TypeScript                 | Scheduled HTTP checks, retries and stale-result detection                        | Planned                                                                                                             |
| packages/domain            | TypeScript                 | Shared rules for permissions, interpreting check results and coordinating work   | Permissions and rules for members and assets implemented                                                            |
| packages/shared            | TypeScript                 | Request, response and event contracts used by the web app, API and worker        | Health, error, authentication and workspace contracts implemented                                                   |
| packages/db                | PostgreSQL and Prisma      | Tenant-scoped data, transactions and migrations                                  | Schema, migration, database client, integrity checks and tests implemented                                          |
| packages/config            | TypeScript and ESLint      | Compiler presets, lint rules and import boundaries                               | Implemented                                                                                                         |
| tests/browser              | Playwright                 | End-to-end tests of the web app, API, database and emails                        | Public pages, authentication, workspaces and navigation implemented                                                 |
| agents/python              | Python                     | Report authorized host metrics from Windows and Linux                            | Planned, after the MVP                                                                                              |
| compose.yaml, infra/docker | Docker Compose             | Local database, application processes and a controllable test endpoint           | Local PostgreSQL implemented                                                                                        |

Planned locations contain only a README and, for npm workspaces, a package manifest.

## Dependency rules

```mermaid
flowchart LR
    web[apps/web] --> shared[packages/shared]
    web --> domain
    api[apps/api] --> shared
    api --> domain[packages/domain]
    api --> db[packages/db]
    worker[apps/worker] --> shared
    worker --> domain
    worker --> db
    domain --> shared
    web -. REST, later also WebSocket .-> api
```

- Applications are entry points. No workspace imports them.
- The web app never imports the database package. It reads data through the API, which verifies membership.
- Prisma and the PostgreSQL driver are internal to `packages/db`. The API and worker use its public interface.
- Browser tests use the applications only from outside. From other workspaces, they import only the test database of `packages/db`.
- Domain rules do not depend on NestJS, React or Prisma. The API and worker load data, call the rules and persist the outcome.
- Shared contracts depend on no other workspace and run in both the browser and Node.js. The API's DTO classes implement them, and the web app checks responses against them.

Inside the web app, `lib`, `components`, `features`, `layouts`, `pages` and `app` build on each other in this order, and features do not import each other. See the [frontend guide](frontend.md#structure).

ESLint enforces these rules through `packages/config/eslint.js`.

## Processes

The web application uses the domain package only to explain rules, such as the permissions of the roles, and to describe fields of forms. The API decides what a user may do. The API and worker are entry points into the same modular monolith. They share domain logic and one database. Use PostgreSQL to claim scheduled runs at first. Introduce a broker when separate consumers or delivery guarantees justify it. Add a cache only after measuring the workload. AI recommendations can be evaluated separately once real incident records exist.

## First outage

1. An Admin registers a service, selects an owner and enables a monitor. Start with one monitor per service and a controlled demo target.
2. The worker claims a scheduled run. It records the scheduled time, outcome, elapsed time and status code. A missing worker result is different from an HTTP timeout returned by the worker.
3. Lock the monitor row, record the run once and apply results in scheduled order. Ignore older runs for state transitions. After three consecutive failures, open one incident, one primary task and an in-app notification in the same transaction. If the owner is unavailable, route the task to **Unassigned** and alert the admins.
4. **Acknowledge** moves the primary task to **In Progress**. Starting that task does the same in reverse. Both views use the task's assignee. The in-app inbox is durable. WebSocket updates tell connected clients to refresh their authorized workspace data.
5. Two consecutive successes confirm recovery. Keep the incident open until the engineer records the outcome and selects **Resolve**. A new failure before resolution blocks closure and stays on the same record. A new outage after resolution gets a new incident.
6. Keep preventive tasks independent. Recording a fix must not complete unrelated work.

## Failure handling

- If two check intervals pass without a result, mark the service **Unknown**. Preserve the open incident. Require fresh evidence before closing it.
- A retry uses the original run identifier. A duplicate delivery must not advance a counter, create another task or notify the team twice.
- Use approved demo destinations, bounded timeouts and no redirects for the first checker. Keep response bodies and credentials out of check history.
- Reconnect by refreshing from the API. Do not depend on every browser receiving every WebSocket message.

## Product measurements

Track first acknowledgement and confirmed recovery separately from administrative closure. Compare elapsed time from incident creation to each milestone. Report unassigned incidents and duplicate primary tasks. These are pilot measurements, with no assumed performance claims.
