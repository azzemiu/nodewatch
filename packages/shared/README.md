# @nodewatch/shared

Contracts exchanged between the web app, API and worker. It currently contains the types of the health, authentication, workspace and asset endpoints and of error responses, and those of the planned endpoints for locations, tags and relationships of [assets](../../docs/assets-architecture.md#api).

**Assets have two kinds of information.** `AssetOverview` and `AssetReference` are for every member, also Viewers. `AssetDetails`, `AssetListDetails` and `RelationshipResponse` need `assets:view-details`. Never move a field from the second kind to the first, and never make it optional there. TypeScript accepts objects with more fields than a contract has, so the API must build answers field by field. The [guide](../../docs/assets-architecture.md#permissions) explains the rules. The API's DTO classes implement them, so a difference is a compile error.

WebSocket event types and common constants will follow with the features that need them.

- Business rules belong in `@nodewatch/domain`, not here.
- Do not depend on other workspaces or on Node.js or browser APIs.
- Add a contract when a second workspace needs it. Do not copy all DTOs in advance.
- `npm run build:shared` compiles the package to `dist`, which Git ignores. `check` and the build, test and `dev:api` commands run it.
