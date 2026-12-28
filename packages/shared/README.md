# @nodewatch/shared

Contracts exchanged between the web app, API and worker. It currently contains the types of the health, authentication and workspace endpoints and of error responses. The API's DTO classes implement them, so a difference is a compile error.

WebSocket event types and common constants will follow with the features that need them.

- Business rules belong in `@nodewatch/domain`, not here.
- Do not depend on other workspaces or on Node.js or browser APIs.
- Add a contract when a second workspace needs it. Do not copy all DTOs in advance.
- `npm run build:shared` compiles the package to `dist`, which Git ignores. `check` and the build, test and `dev:api` commands run it.
